import { z } from "zod";

// Each schema does two jobs: it checks data while the app runs, and
// z.infer turns it into a TypeScript type, so the two can't disagree.

const repoEntrySchema = z.object({
  path: z.string(),
  type: z.enum(["file", "folder"]),
  /** In bytes. Always 0 for folders. */
  size: z.number(),
});
export type RepoEntry = z.infer<typeof repoEntrySchema>;

const repoFileSchema = z.object({
  path: z.string(),
  /** Why we picked this file. */
  reason: z.string(),
  content: z.string(),
  /** True when we kept only the start of a long file. */
  isCut: z.boolean(),
});
export type RepoFile = z.infer<typeof repoFileSchema>;

export const repoDataSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  commit: z.string(),
  entries: z.array(repoEntrySchema),
  /** The picked files, most important first. */
  files: z.array(repoFileSchema),
});
export type RepoData = z.infer<typeof repoDataSchema>;
