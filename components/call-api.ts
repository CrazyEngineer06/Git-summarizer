import type { ApiFailure } from "@/lib/repo-response";

/** Calls one of our endpoints. Never throws: problems become an ApiFailure. */
export async function callApi<Success extends { ok: true }>(
  path: string,
  request: { url: string; commit?: string },
): Promise<Success | ApiFailure> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    return await response.json();
  } catch {
    return {
      ok: false,
      code: "unexpected",
      message: "Couldn't reach the app's server. Is it still running?",
    };
  }
}

export function describeFailure({ message, retryAt }: ApiFailure): string {
  if (!retryAt) return message;
  const time = new Date(retryAt).toLocaleTimeString([], { timeStyle: "short" });
  return `${message} Try again after ${time}.`;
}
