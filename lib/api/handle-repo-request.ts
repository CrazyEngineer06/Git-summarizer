import "server-only";
import { z } from "zod";
import { AppError, type AppErrorCode } from "../app-error";
import type { RepoTarget } from "../github/load-repo";
import { parseRepoUrl } from "../github/parse-repo-url";
import type { ApiFailure } from "../repo-response";

const requestSchema = z.object({
  url: z.string(),
  /** The commit the page is showing, if it has one already. */
  commit: z.string().optional(),
});

const STATUS: Record<AppErrorCode, number> = {
  bad_request: 400,
  not_found: 404,
  too_large: 422,
  empty_repo: 422,
  rate_limited: 429,
  bad_token: 500,
  missing_key: 500,
  bad_key: 500,
  llm_failed: 502,
  unavailable: 502,
};

/**
 * The part every repo endpoint shares: check the request, do the work, and
 * turn errors into answers that are safe to show.
 */
export async function handleRepoRequest(
  request: Request,
  work: (target: RepoTarget) => Promise<object>,
): Promise<Response> {
  try {
    return Response.json(await work(await readTarget(request)));
  } catch (error) {
    if (error instanceof AppError) {
      const failure: ApiFailure = {
        ok: false,
        code: error.code,
        message: error.message,
        retryAt: error.retryAt?.toISOString(),
      };
      return Response.json(failure, { status: STATUS[error.code] });
    }
    // Log the details here, but don't send internal errors to the browser.
    console.error("[api] unexpected error:", error);
    const failure: ApiFailure = {
      ok: false,
      code: "unexpected",
      message: "Something went wrong on our side. Please try again.",
    };
    return Response.json(failure, { status: 500 });
  }
}

async function readTarget(request: Request): Promise<RepoTarget> {
  // Browsers don't let other websites send JSON here without permission, so
  // this stops a page in another tab from using up your request limits.
  const isJson = request.headers
    .get("content-type")
    ?.toLowerCase()
    .startsWith("application/json");
  const body = requestSchema.safeParse(
    isJson ? await request.json().catch(() => null) : null,
  );
  if (!body.success) {
    throw new AppError("bad_request", "The request must be JSON with a url.");
  }

  // The browser checked the URL already, but anyone can call this directly.
  const parsed = parseRepoUrl(body.data.url);
  if (!parsed.ok) throw new AppError("bad_request", parsed.error);
  const { owner, repo } = parsed.value;
  return { owner, repo, commit: body.data.commit };
}
