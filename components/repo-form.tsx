"use client";

import { useState, type FormEvent } from "react";
import { parseRepoUrl } from "@/lib/github/parse-repo-url";
import type {
  DiagramSuccess,
  FlowSuccess,
  RepoSuccess,
  SummarySuccess,
} from "@/lib/repo-response";
import { AnswerSection } from "./answer-section";
import { callApi, describeFailure } from "./call-api";
import { DiagramDetails } from "./diagram-details";
import { FlowDetails } from "./flow-details";
import { ProgressList } from "./progress-list";
import { RepoResult } from "./repo-result";
import { SummaryText } from "./summary-text";
import { useAnswer } from "./use-answer";

// The form is always in exactly one of these states, so it can't show
// "loading" and an error at the same time.
type State =
  | { step: "idle" }
  | { step: "loading"; name: string; hasExtraPath: boolean }
  | { step: "error"; message: string; isUrlProblem: boolean }
  | { step: "done"; result: RepoSuccess };

export function RepoForm() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<State>({ step: "idle" });
  const summary = useAnswer<SummarySuccess>("/api/summary");
  const diagram = useAnswer<DiagramSuccess>("/api/diagram");
  const flow = useAnswer<FlowSuccess>("/api/flow");
  const isLoading = state.step === "loading";
  const hasFiles = state.step === "done" && state.result.files.length > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;

    const parsed = parseRepoUrl(url);
    if (!parsed.ok) {
      setState({ step: "error", message: parsed.error, isUrlProblem: true });
      return;
    }

    const { owner, repo, hasExtraPath } = parsed.value;
    setState({ step: "loading", name: `${owner}/${repo}`, hasExtraPath });
    const result = await callApi<RepoSuccess>("/api/repo", { url });
    if (!result.ok) {
      setState({
        step: "error",
        message: describeFailure(result),
        isUrlProblem: result.code === "not_found",
      });
      return;
    }

    setState({ step: "done", result });
    // Without any files, there is nothing for Gemini to explain.
    if (result.files.length === 0) return;

    // The files are on the page now. The slower parts load separately, so if one of
    // them fails, the others still appear.
    void summary.load(result);
    void diagram.load(result);
    void flow.load(result);
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="repo-url">GitHub repository URL</label>
        <div className="row">
          <input
            id="repo-url"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://github.com/owner/repo"
            value={url}
            readOnly={isLoading}
            onChange={(event) => {
              setUrl(event.target.value);
              if (state.step === "error") setState({ step: "idle" });
            }}
            aria-invalid={state.step === "error" && state.isUrlProblem}
            aria-describedby="repo-message"
          />
          <button type="submit" aria-disabled={isLoading}>
            {isLoading ? "Fetching…" : "Analyze"}
          </button>
        </div>
      </form>

      <div id="repo-message" className="message" aria-live="polite">
        {state.step === "loading" && (
          <p>
            Fetching <strong>{state.name}</strong> from GitHub…
            {state.hasExtraPath &&
              " Your link points inside the repo, but the whole repo will be analyzed."}
          </p>
        )}
        {state.step === "error" && <p className="error">{state.message}</p>}
      </div>

      {(state.step === "loading" || (state.step === "done" && hasFiles)) && (
        <ProgressList
          steps={[
            {
              name: "Get the files from GitHub",
              step: isLoading ? "loading" : "done",
            },
            ...[
              { name: "Write the summary", state: summary.state },
              { name: "Draw the architecture", state: diagram.state },
              { name: "Follow one important flow", state: flow.state },
            ].map((part) => ({
              name: part.name,
              step: isLoading ? ("waiting" as const) : part.state.step,
            })),
          ]}
        />
      )}

      {state.step === "done" && (
        <RepoResult result={state.result}>
          {hasFiles && (
            <>
              <AnswerSection
                title="Summary"
                loadingText="Gemini is reading the code. This can take a minute or two when it's busy…"
                state={summary.state}
                onRetry={() => summary.load(state.result)}
              >
                {(result) => (
                  <SummaryText
                    owner={state.result.owner}
                    repo={state.result.repo}
                    result={result}
                  />
                )}
              </AnswerSection>
              <AnswerSection
                title="Architecture"
                loadingText="Gemini is working out the main parts…"
                state={diagram.state}
                onRetry={() => diagram.load(state.result)}
              >
                {(result) => (
                  <DiagramDetails
                    kind="parts"
                    title="Architecture diagram"
                    source={state.result}
                    diagram={result.diagram}
                  />
                )}
              </AnswerSection>
              <AnswerSection
                title="One important flow"
                loadingText="Gemini is following one flow through the code…"
                state={flow.state}
                onRetry={() => flow.load(state.result)}
              >
                {(result) => (
                  <FlowDetails source={state.result} flow={result.flow} />
                )}
              </AnswerSection>
            </>
          )}
        </RepoResult>
      )}
    </>
  );
}
