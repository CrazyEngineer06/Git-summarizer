import { handleRepoRequest } from "@/lib/api/handle-repo-request";
import { cache } from "@/lib/cache";
import { loadFlow } from "@/lib/flow/load-flow";
import { loadRepo } from "@/lib/github/load-repo";
import type { FlowSuccess } from "@/lib/repo-response";

export function POST(request: Request): Promise<Response> {
  return handleRepoRequest(request, async (target): Promise<FlowSuccess> => {
    const { data } = await loadRepo(target, cache);
    const { flow, fromCache } = await loadFlow(data, cache);
    return { ok: true, commit: data.commit, flow, fromCache };
  });
}
