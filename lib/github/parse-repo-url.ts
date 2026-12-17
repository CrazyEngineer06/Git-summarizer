export type ParsedRepo = {
  owner: string;
  repo: string;
  /** True when the link pointed inside the repo, e.g. /tree/main/src. */
  hasExtraPath: boolean;
};

// Either ok is true and there is a repo, or ok is false and there is an error.
// TypeScript makes callers check `ok` before using the repo.
export type ParseResult =
  | { ok: true; value: ParsedRepo }
  | { ok: false; error: string };

const EXAMPLE = "https://github.com/vercel/next.js";

const OWNER_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;
const REPO_PATTERN = /^[a-z0-9_.-]{1,100}$/i;

function fail(error: string): ParseResult {
  return { ok: false, error };
}

export function parseRepoUrl(input: string): ParseResult {
  const text = input.trim();
  if (!text) {
    return fail(`Paste a GitHub repository URL, such as ${EXAMPLE}`);
  }

  // People often paste "github.com/owner/repo" without the https:// part.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
    ? text
    : `https://${text}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return fail(`That isn't a valid URL. Try something like ${EXAMPLE}`);
  }

  // Compare the whole hostname. A check like text.includes("github.com")
  // would also accept "github.com.evil.example".
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  const isGitHub =
    url.hostname === "github.com" || url.hostname === "www.github.com";
  if (!isWeb || !isGitHub) {
    return fail(`Only github.com links work. Try something like ${EXAMPLE}`);
  }

  const [owner, rawRepo, ...rest] = url.pathname.split("/").filter(Boolean);
  if (!owner || !rawRepo) {
    return fail(
      `That link is missing the repository name. Try something like ${EXAMPLE}`,
    );
  }

  const repo = rawRepo.replace(/\.git$/i, "");
  const isRepoNameValid =
    REPO_PATTERN.test(repo) && repo !== "." && repo !== "..";
  if (!OWNER_PATTERN.test(owner) || !isRepoNameValid) {
    return fail(
      `That doesn't look like a GitHub repository. Try something like ${EXAMPLE}`,
    );
  }

  return { ok: true, value: { owner, repo, hasExtraPath: rest.length > 0 } };
}
