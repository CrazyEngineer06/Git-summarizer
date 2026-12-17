import { useRef, useState } from "react";
import type { RepoSuccess } from "@/lib/repo-response";
import { callApi, describeFailure } from "./call-api";

export type AnswerState<Success> =
  | { step: "loading" }
  | { step: "error"; message: string }
  | { step: "done"; result: Success };

/** Loads one part of the page that Gemini writes, such as the summary. */
export function useAnswer<Success extends { ok: true }>(path: string) {
  const [state, setState] = useState<AnswerState<Success>>({ step: "loading" });
  // Counts requests, so a slow answer for an earlier repo is ignored.
  const latestRun = useRef(0);

  async function load({ owner, repo, commit }: RepoSuccess) {
    const run = ++latestRun.current;
    setState({ step: "loading" });
    const result = await callApi<Success>(path, {
      url: `https://github.com/${owner}/${repo}`,
      commit,
    });
    if (run !== latestRun.current) return;
    setState(
      result.ok
        ? { step: "done", result }
        : { step: "error", message: describeFailure(result) },
    );
  }

  return { state, load };
}
