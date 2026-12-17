import { type ReactNode, useId } from "react";
import type { AnswerState } from "./use-answer";

type Props<Success> = {
  title: string;
  loadingText: string;
  state: AnswerState<Success>;
  onRetry: () => void;
  children: (result: Success) => ReactNode;
};

/** A section of the page with its own loading and error messages. */
export function AnswerSection<Success>({
  title,
  loadingText,
  state,
  onRetry,
  children,
}: Props<Success>) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId}>{title}</h3>
      <div aria-live="polite">
        {state.step === "loading" && <p>{loadingText}</p>}
        {state.step === "error" && <p className="error">{state.message}</p>}
      </div>
      {state.step === "error" && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
      {state.step === "done" && children(state.result)}
    </section>
  );
}
