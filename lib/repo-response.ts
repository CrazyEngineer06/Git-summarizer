import type { AppErrorCode } from "./app-error";
import type { Diagram } from "./diagram/diagram-data";
import type { Flow } from "./flow/flow-data";
import type { RepoFile } from "./github/repo-data";
import type { ImportLink } from "./imports/types";
import type { SkippedGroup } from "./selection/select-files";
import type { Summary } from "./summary/summary-data";

// What our API sends to the browser. Both sides import these types.

export type ApiFailure = {
  ok: false;
  code: AppErrorCode | "unexpected";
  message: string;
  /** ISO date. The browser shows it in the user's own time zone. */
  retryAt?: string;
};

export type RepoSuccess = {
  ok: true;
  owner: string;
  repo: string;
  commit: string;
  fromCache: boolean;
  fileCount: number;
  folderCount: number;
  files: RepoFile[];
  leftOutCount: number;
  /** Only the first ones; a big repo has thousands. */
  leftOutPaths: string[];
  skipped: SkippedGroup[];
  links: ImportLink[];
  /** Languages in this repo whose imports we can't check. */
  uncheckedLanguages: string[];
};

export type SummarySuccess = {
  ok: true;
  commit: string;
  fromCache: boolean;
  summary: Summary;
};

export type FlowSuccess = {
  ok: true;
  commit: string;
  fromCache: boolean;
  flow: Flow;
};

export type DiagramSuccess = {
  ok: true;
  commit: string;
  fromCache: boolean;
  diagram: Diagram;
};
