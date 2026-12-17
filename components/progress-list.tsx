type Step = {
  name: string;
  step: "waiting" | "loading" | "done" | "error";
};

const LOOKS = {
  waiting: { mark: "○", text: "waiting" },
  loading: { mark: "●", text: "working…" },
  done: { mark: "✓", text: "done" },
  error: { mark: "✕", text: "failed, see below" },
};

/** Shows how far the analysis is. Disappears when nothing is left to do. */
export function ProgressList({ steps }: { steps: Step[] }) {
  if (!steps.some(({ step }) => step === "loading")) return null;
  return (
    <ul className="progress" aria-label="Progress">
      {steps.map(({ name, step }) => (
        <li key={name} className={step}>
          <span className="mark" aria-hidden="true">
            {LOOKS[step].mark}
          </span>
          <span>
            {name}: {LOOKS[step].text}
          </span>
        </li>
      ))}
    </ul>
  );
}
