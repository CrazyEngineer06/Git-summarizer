import "server-only";
import { notFoundError, AppError } from "../app-error";

const API = "https://api.github.com";
const TIMEOUT_MS = 20_000;
// Only for connection problems. We never repeat a request GitHub answered.
const MAX_ATTEMPTS = 3;
const PAUSE_MS = 400;

export const JSON_FORMAT = "application/vnd.github+json";
export const RAW_FORMAT = "application/vnd.github.raw+json";
export const SHA_FORMAT = "application/vnd.github.sha";

function getToken(): string | undefined {
  return process.env.GITHUB_TOKEN?.trim() || undefined;
}

function tokenAdvice(): string {
  return getToken()
    ? ""
    : " Adding a GITHUB_TOKEN to .env.local raises the limit from 60 to 5,000 requests an hour.";
}

/** Calls GitHub and turns every kind of failure into a AppError. */
export async function githubGet(
  path: string,
  accept: string = JSON_FORMAT,
): Promise<Response> {
  const token = getToken();
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "repo-summarizer",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchWithRetry(path, headers);

  const remaining = response.headers.get("x-ratelimit-remaining") ?? "?";
  console.log(
    `[github] GET ${path} -> ${response.status} (${remaining} requests left)`,
  );

  if (!response.ok) throw await toAppError(response);
  return response;
}

async function fetchWithRetry(
  path: string,
  headers: Record<string, string>,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${API}${path}`, {
        headers,
        // We have our own cache, so Next.js must not add a second one.
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Read the whole answer here, because the connection can also drop
      // halfway through it.
      const body = await response.arrayBuffer();
      return new Response(body, response);
    } catch (error) {
      console.error(`[github] GET ${path} failed (try ${attempt}):`, error);
      if (attempt < MAX_ATTEMPTS) {
        // Give the connection a moment to recover, and longer each time.
        await new Promise((resolve) => setTimeout(resolve, attempt * PAUSE_MS));
        continue;
      }
      throw new AppError(
        "unavailable",
        "Couldn't reach GitHub. Check your internet connection and try again.",
      );
    }
  }
}

/**
 * Stops before a batch of downloads that GitHub's limit would interrupt.
 * Otherwise we would use up the remaining requests and have nothing to show.
 */
export function assertRequestsLeft(latest: Response, needed: number): void {
  const remaining = latest.headers.get("x-ratelimit-remaining");
  if (remaining === null || Number(remaining) >= needed) return;
  throw new AppError(
    "rate_limited",
    `This repository needs ${needed} more GitHub requests, but only ${remaining} are left this hour.${tokenAdvice()}`,
    readResetTime(latest.headers),
  );
}

async function toAppError(response: Response): Promise<AppError> {
  const { status, headers } = response;
  const body = await response.text().catch(() => "");

  // GitHub uses 403 for several problems, so look for signs of a rate limit.
  const isRateLimit =
    status === 429 ||
    (status === 403 &&
      (headers.get("x-ratelimit-remaining") === "0" ||
        headers.has("retry-after") ||
        /rate limit/i.test(body)));
  if (isRateLimit) {
    return new AppError(
      "rate_limited",
      `GitHub's request limit has been reached.${tokenAdvice()}`,
      readRetryTime(headers),
    );
  }

  switch (status) {
    case 401:
      return new AppError(
        "bad_token",
        "GitHub rejected the token. Check GITHUB_TOKEN in .env.local, then restart the app.",
      );
    case 404:
      return notFoundError();
    case 409:
      return new AppError("empty_repo", "This repository is empty.");
    case 403:
    case 451:
      return new AppError(
        "unavailable",
        "GitHub doesn't allow access to this repository.",
      );
    default:
      return new AppError(
        "unavailable",
        `GitHub had a problem (status ${status}). Try again in a few minutes.`,
      );
  }
}

function readRetryTime(headers: Headers): Date | undefined {
  const waitSeconds = Number(headers.get("retry-after"));
  if (waitSeconds > 0) return new Date(Date.now() + waitSeconds * 1000);
  return headers.get("x-ratelimit-remaining") === "0"
    ? readResetTime(headers)
    : undefined;
}

function readResetTime(headers: Headers): Date | undefined {
  const seconds = Number(headers.get("x-ratelimit-reset"));
  return seconds > 0 ? new Date(seconds * 1000) : undefined;
}
