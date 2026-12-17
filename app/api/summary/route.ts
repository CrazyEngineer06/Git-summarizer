import { handleRepoRequest } from "@/lib/api/handle-repo-request";
import { cache } from "@/lib/cache";
import { loadRepo } from "@/lib/github/load-repo";
import type { SummarySuccess } from "@/lib/repo-response";
import { loadSummary } from "@/lib/summary/load-summary";

// Separate from /api/repo, so the page can show the files straight away
// and keep them if Gemini fails.
export function POST(request: Request): Promise<Response> {
  return handleRepoRequest(request, async (target): Promise<SummarySuccess> => {
    const { data } = await loadRepo(target, cache);
    const { summary, fromCache } = await loadSummary(data, cache);
    return { ok: true, commit: data.commit, summary, fromCache };
  });
}
