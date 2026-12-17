import "server-only";
import { AppError } from "../app-error";
import type { Cache } from "../cache/types";
import type { RepoData } from "../github/repo-data";
import { findImports } from "../imports/find-imports";
import { findUses } from "../imports/find-uses";
import { askGemini } from "../llm/gemini";
import { loadAnswer } from "../llm/load-answer";
import { buildRepoInput, SAFETY_RULES } from "../llm/repo-prompt";
import { checkFlow } from "./check-flow";
import { flowDraftSchema, flowSchema, type Flow } from "./flow-data";

// Raise this when the instructions, schemas, checks or import rules change,
// so that flows made by older code are ignored.
const FLOW_VERSION = 3;

// One or two boxes don't explain anything.
const MIN_STEPS = 3;

const INSTRUCTIONS = `You draw flowcharts for developers who are new to a code repository.
Pick the one user or data flow that best explains what the project is for, and follow it through the code from start to end.

Choosing the flow:
- Choose the main thing the project does, such as a user creating a post, or a library handling one call. Avoid side topics such as settings, builds and tests.
- Start at the user's action or the incoming call, and follow it until the result is saved, shown or returned. Don't stop halfway.
- Prefer a flow that passes through several files. If a page sends a request to a server in the same repository, the next step is in the server file that handles that address, followed by its checks and its database query.
- For a library or framework, follow its own source files while it does its main job once, such as handling one request. Don't start in a program that uses it.
- Stay with one action. Don't join it to a different page or action that comes before or after it.
- Every step must happen in a file whose content is in the input. Leave out steps in other files.
- If the files show no flow at all, for example because they are only documentation, return no steps.

Writing steps:
- Each step is one thing that happens, at one line of code. Quote that line.
- A quote is one line, copied exactly from the file. It must be code, not a comment or an example from the documentation, and long enough to recognize.
- Pick the line that does the work, such as a call, a check or a query, rather than the first line of a function. Don't quote import lines or lone brackets.
- Put the steps in the order in which they run.

Connecting steps:
- Every step except the last ones leads to at least one other step. Every step except the first is reached from an earlier one.
- For each arrow, quote the line in the current step's file that leads to the next step, such as the function call or the web request.
- An arrow means that this line makes the next step run. If the next step is in another file, the line must name that file, its address, or a function or class in it.
- Don't draw arrows back to show that a call returns. If a function calls another file and then does something else itself, draw both arrows from the line that makes the call.
- If the code decides between two ways to go on, add an arrow for each and say when it is taken.
- Every step and arrow is checked against the code, and those without proof are thrown away. Don't guess.

Write labels in plain English, as plain text.

${SAFETY_RULES}`;

export async function loadFlow(
  data: RepoData,
  cache: Cache,
): Promise<{ flow: Flow; fromCache: boolean }> {
  const { value, fromCache } = await loadAnswer({
    name: "flow",
    version: FLOW_VERSION,
    data,
    cache,
    schema: flowSchema,
    create: async () => {
      const imports = findImports(data.files, data.entries).links;
      const links = [...imports, ...findUses(data.files, imports)];
      const draft = await askGemini({
        instructions: INSTRUCTIONS,
        input: buildRepoInput(data, links),
        schema: flowDraftSchema,
      });
      const flow = checkFlow(draft, data, links);
      console.log(
        `[flow] kept ${flow.nodes.length} of ${draft.steps.length} steps and ${flow.edges.length} arrows, rejected ${flow.rejected.length}`,
      );
      // No steps at all is a real answer: this repo has no flow to show.
      if (draft.steps.length > 0 && flow.nodes.length < MIN_STEPS) {
        console.log("[flow] too little left:", flow.rejected);
        throw new AppError(
          "llm_failed",
          "Too little of the flow that Gemini suggested could be found in the code. Trying again often helps.",
        );
      }
      return flow;
    },
  });
  return { flow: value, fromCache };
}
