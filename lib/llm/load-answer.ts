import "server-only";
import type { z } from "zod";
import { AppError } from "../app-error";
import type { Cache } from "../cache/types";
import { REPO_CACHE_VERSION } from "../github/load-repo";
import type { RepoData } from "../github/repo-data";
import { getModel } from "./gemini";

type Options<T> = {
  /** What kind of answer this is, such as "summary". */
  name: string;
  /** Raise it when the instructions, schema or checks change. */
  version: number;
  data: RepoData;
  cache: Cache;
  schema: z.ZodType<T>;
  /** Asks Gemini and checks the answer. Runs only if nothing is saved. */
  create: () => Promise<T>;
};

/** Returns the saved answer for this exact commit, or creates and saves it. */
export async function loadAnswer<T>(
  options: Options<T>,
): Promise<{ value: T; fromCache: boolean }> {
  const { name, version, data, cache, schema, create } = options;
  // The repo version matters too: it changes when we pick different files.
  const versions = `v${REPO_CACHE_VERSION}.${version}`;
  const key = `${name}:${versions}:${getModel()}:${data.owner}/${data.repo}@${data.commit}`;

  const saved = schema.safeParse(await cache.get(key));
  if (saved.success) return { value: saved.data, fromCache: true };

  // Without any files, Gemini could only guess.
  if (data.files.length === 0) {
    throw new AppError(
      "empty_repo",
      "This repository has no code or documentation that we can read.",
    );
  }

  const value = await create();
  await cache.set(key, value);
  return { value, fromCache: false };
}
