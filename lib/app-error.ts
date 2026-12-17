export type AppErrorCode =
  | "bad_request"
  | "not_found"
  | "too_large"
  | "empty_repo"
  | "rate_limited"
  | "bad_token"
  | "missing_key"
  | "bad_key"
  | "llm_failed"
  | "unavailable";

/** A problem we expect and can explain. The message is shown to the user. */
export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
    /** When it makes sense to try again, if we were told. */
    readonly retryAt?: Date,
  ) {
    super(message);
    this.name = "AppError";
  }
}

// GitHub gives the same answer for missing and private repos, so we do too.
export function notFoundError(): AppError {
  return new AppError(
    "not_found",
    "Repository not found. It may be private, or the link may have a typo. Only public repositories are supported.",
  );
}
