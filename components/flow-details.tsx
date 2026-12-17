import type { Flow } from "@/lib/flow/flow-data";
import { count } from "./count";
import { DiagramDetails } from "./diagram-details";

type Props = {
  source: { owner: string; repo: string; commit: string };
  flow: Flow;
};

export function FlowDetails({ source, flow }: Props) {
  if (flow.nodes.length === 0) {
    return (
      <p className="muted">
        Gemini found no clear flow in the files we read. That is normal for
        projects that are mostly documentation.
      </p>
    );
  }
  return (
    <>
      <h4>{flow.title}</h4>
      <p>{flow.description}</p>
      {flow.rejected.length > 0 && (
        <p className="muted">
          We left out {count(flow.rejected.length, "suggestion")} that the code
          didn&apos;t support, so some steps may be missing.
        </p>
      )}
      <DiagramDetails
        kind="steps"
        title={`Flowchart: ${flow.title}`}
        source={source}
        diagram={flow}
      />
    </>
  );
}
