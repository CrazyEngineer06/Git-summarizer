import { describe, expect, it } from "vitest";
import { parseRepoUrl } from "./parse-repo-url";

describe("parseRepoUrl", () => {
  it.each([
    "https://github.com/vercel/next.js",
    "http://github.com/vercel/next.js",
    "https://www.github.com/vercel/next.js/",
    "github.com/vercel/next.js",
    "  https://github.com/vercel/next.js  ",
    "https://github.com/vercel/next.js.git",
    "https://github.com/vercel/next.js?tab=readme-ov-file#readme",
  ])("accepts %s", (input) => {
    expect(parseRepoUrl(input)).toEqual({
      ok: true,
      value: { owner: "vercel", repo: "next.js", hasExtraPath: false },
    });
  }); 

  it("notices links that point inside a repo", () => {
    expect(
      parseRepoUrl("https://github.com/vercel/next.js/tree/canary/docs"),
    ).toEqual({
      ok: true,
      value: { owner: "vercel", repo: "next.js", hasExtraPath: true },
    });
  });

  it.each([
    ["", "Paste a GitHub"],
    ["   ", "Paste a GitHub"],
    ["not a url", "valid URL"],
    ["https://gitlab.com/owner/repo", "Only github.com"],
    ["https://github.com.evil.example/owner/repo", "Only github.com"],
    ["https://github.com@evil.example/owner/repo", "Only github.com"],
    ["ftp://github.com/owner/repo", "Only github.com"],
    ["https://github.com", "missing the repository name"],
    ["https://github.com/vercel", "missing the repository name"],
    ["https://github.com/own%20er/repo", "doesn't look like"],
    ["https://github.com/owner/.git", "doesn't look like"],
  ])("rejects %j", (input, message) => {
    const result = parseRepoUrl(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });
});
