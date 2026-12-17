import "server-only";
import type { Cache } from "../cache/types";
import type { RepoData } from "../github/repo-data";
import { askGemini } from "../llm/gemini";
import { loadAnswer } from "../llm/load-answer";
import { buildRepoInput, SAFETY_RULES } from "../llm/repo-prompt";
import { checkSummary } from "./check-summary";
import { summarySchema, type Summary } from "./summary-data";

// Raise this when the instructions, schema or checks change, so that
// summaries made by older code are ignored.
const SUMMARY_VERSION = 2;

const INSTRUCTIONS = `You explain code repositories to developers who are new to them.
Write in plain English, with short sentences and no marketing language. Explain any term a junior developer may not know.
Write plain text, not Markdown.
Copy file and folder paths exactly as they are given.
When the README and the code disagree, trust the code.

${SAFETY_RULES}`;

export async function loadSummary(
  data: RepoData,
  cache: Cache,
): Promise<{ summary: Summary; fromCache: boolean }> {
  const { value, fromCache } = await loadAnswer({
    name: "summary",
    version: SUMMARY_VERSION,
    data,
    cache,
    schema: summarySchema,
    create: async () => {
      const answer = await askGemini({
        instructions: INSTRUCTIONS,
        input: buildRepoInput(data),
        schema: summarySchema,
      });
      const { summary, droppedCount } = checkSummary(answer, data);
      if (droppedCount > 0) {
        console.log(`[summary] dropped ${droppedCount} items with unknown paths`);
      }
      return summary;
    },
  });
  return { summary: value, fromCache };
}
