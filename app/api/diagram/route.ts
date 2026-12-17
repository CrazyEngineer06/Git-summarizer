import { handleRepoRequest } from "@/lib/api/handle-repo-request";
import { cache } from "@/lib/cache";
import { loadDiagram } from "@/lib/diagram/load-diagram";
import { loadRepo } from "@/lib/github/load-repo";
import type { DiagramSuccess } from "@/lib/repo-response";

export function POST(request: Request): Promise<Response> {
  return handleRepoRequest(request, async (target): Promise<DiagramSuccess> => {
    const { data } = await loadRepo(target, cache);
    const { diagram, fromCache } = await loadDiagram(data, cache);
    return { ok: true, commit: data.commit, diagram, fromCache };
  });
}
