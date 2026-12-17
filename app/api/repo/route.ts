import { handleRepoRequest } from "@/lib/api/handle-repo-request";
import { cache } from "@/lib/cache";
import { loadRepo } from "@/lib/github/load-repo";
import { findImports } from "@/lib/imports/find-imports";
import type { RepoSuccess } from "@/lib/repo-response";
import { selectFiles } from "@/lib/selection/select-files";

const MAX_LISTED_PATHS = 200;

export function POST(request: Request): Promise<Response> {
  return handleRepoRequest(request, async (target): Promise<RepoSuccess> => {
    const { data, fromCache } = await loadRepo(target, cache);
    const fileCount = data.entries.filter((e) => e.type === "file").length;
    // These are quick to work out again, so we don't cache them.
    const { leftOut, skipped } = selectFiles(data.entries);
    const { links, uncheckedLanguages } = findImports(data.files, data.entries);

    return {
      ok: true,
      owner: data.owner,
      repo: data.repo,
      commit: data.commit,
      fromCache,
      fileCount,
      folderCount: data.entries.length - fileCount,
      files: data.files,
      leftOutCount: leftOut.length,
      leftOutPaths: leftOut.slice(0, MAX_LISTED_PATHS),
      skipped,
      links,
      uncheckedLanguages,
    };
  });
}
