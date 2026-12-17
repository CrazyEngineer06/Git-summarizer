import "server-only";
import { z } from "zod";
import type { Cache } from "../cache/types";
import { mapWithLimit } from "../map-with-limit";
import { MAX_FILE_BYTES, selectFiles } from "../selection/select-files";
import {
  assertRequestsLeft,
  githubGet,
  RAW_FORMAT,
  SHA_FORMAT,
} from "./client";
import { notFoundError, AppError } from "../app-error";
import {
  repoDataSchema,
  type RepoData,
  type RepoEntry,
  type RepoFile,
} from "./repo-data";

// Opening dozens of connections at once makes some of them stall.
const MAX_DOWNLOADS_AT_ONCE = 8;

// Raise this when the saved data or the rules in lib/selection change, so
// that results saved by older code are ignored.
export const REPO_CACHE_VERSION = 3;

// Only the parts of GitHub's answers that we use.
const repoInfoSchema = z.object({
  name: z.string(),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
});

const treeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(
    z.object({
      path: z.string(),
      mode: z.string(),
      type: z.string(),
      sha: z.string(),
      size: z.number().optional(),
    }),
  ),
});
type TreeItem = z.infer<typeof treeSchema>["tree"][number];

const SYMLINK_MODE = "120000";

export type RepoTarget = { owner: string; repo: string; commit?: string };
export type LoadedRepo = { data: RepoData; fromCache: boolean };

export async function loadRepo(
  target: RepoTarget,
  cache: Cache,
): Promise<LoadedRepo> {
  // The summary and diagrams follow the file list, which has just saved this
  // commit. Using it costs no GitHub requests, and all parts of the page
  // describe the same version of the code.
  if (target.commit) {
    const saved = await readSaved(cache, makeKey(target, target.commit));
    if (saved) return { data: saved, fromCache: true };
  }

  const info = await readJson(
    await githubGet(`/repos/${target.owner}/${target.repo}`),
    repoInfoSchema,
  );
  // A token can make private repos visible to us. Version 1 must still
  // refuse them.
  if (info.private) throw notFoundError();

  // Use GitHub's own spelling, so "Vercel/Next.js" and "vercel/next.js"
  // share one cache entry. This also handles renamed repos.
  const owner = info.owner.login;
  const repo = info.name;
  const base = `/repos/${owner}/${repo}`;

  // HEAD means the latest commit on the repo's main branch.
  const commitResponse = await githubGet(`${base}/commits/HEAD`, SHA_FORMAT);
  const commit = (await commitResponse.text()).trim();

  const cacheKey = makeKey({ owner, repo }, commit);
  const saved = await readSaved(cache, cacheKey);
  if (saved) return { data: saved, fromCache: true };

  const treeResponse = await githubGet(
    `${base}/git/trees/${commit}?recursive=1`,
  );
  const tree = await readJson(treeResponse, treeSchema);
  if (tree.truncated) {
    throw new AppError(
      "too_large",
      "This repository is too large. It has more files than GitHub will list in one request.",
    );
  }

  const items = tree.tree.filter(isFileOrFolder);
  const entries: RepoEntry[] = items.map((item) => ({
    path: item.path,
    type: item.type === "tree" ? "folder" : "file",
    size: item.size ?? 0,
  }));

  const { picked } = selectFiles(entries);
  assertRequestsLeft(treeResponse, picked.length);

  const shaByPath = new Map(items.map((item) => [item.path, item.sha]));
  const files = await mapWithLimit(
    picked,
    MAX_DOWNLOADS_AT_ONCE,
    async ({ path, reason }): Promise<RepoFile | null> => {
      const text = await downloadText(`${base}/git/blobs/${shaByPath.get(path)}`);
      return text && { path, reason, ...text };
    },
  );

  const data: RepoData = {
    owner,
    repo,
    commit,
    entries,
    files: files.filter((file) => file !== null),
  };
  await cache.set(cacheKey, data);
  return { data, fromCache: false };
}

function makeKey({ owner, repo }: RepoTarget, commit: string): string {
  return `repo:v${REPO_CACHE_VERSION}:${owner}/${repo}@${commit}`;
}

async function readSaved(cache: Cache, key: string): Promise<RepoData | null> {
  const saved = repoDataSchema.safeParse(await cache.get(key));
  return saved.success ? saved.data : null;
}

// Leaves out submodules (links to other repos) and symlinks, whose content
// is only the path of another file.
function isFileOrFolder(item: TreeItem): boolean {
  return (
    item.type === "tree" || (item.type === "blob" && item.mode !== SYMLINK_MODE)
  );
}

/** Downloads the start of a file. Returns null if it isn't really text. */
async function downloadText(
  path: string,
): Promise<{ content: string; isCut: boolean } | null> {
  const response = await githubGet(path, RAW_FORMAT);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const start = bytes.subarray(0, MAX_FILE_BYTES);
  // Text doesn't contain zero bytes, but binary files nearly always do.
  if (start.includes(0)) return null;

  // "stream" leaves out a character that the cut split in half.
  const isCut = bytes.length > MAX_FILE_BYTES;
  return { content: new TextDecoder().decode(start, { stream: isCut }), isCut };
}

async function readJson<T>(
  response: Response,
  schema: z.ZodType<T>,
): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  const result = schema.safeParse(body);
  if (!result.success) {
    console.error("[github] unexpected answer:", result.error.message);
    throw new AppError(
      "unavailable",
      "GitHub sent an answer we didn't understand. Try again in a few minutes.",
    );
  }
  return result.data;
}
