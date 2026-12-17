import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cache } from "../cache/types";
import { AppError } from "../app-error";
import { loadRepo } from "./load-repo";

// This package stops server code reaching the browser. Tests don't need it.
vi.mock("server-only", () => ({}));

const SHA = "abc1234";
const blob = (path: string, size = 10, mode = "100644") => ({
  path,
  mode,
  type: "blob",
  sha: `sha-${path}`,
  size,
});

const INFO = { name: "Demo", owner: { login: "Acme" }, private: false };
const TREE = {
  truncated: false,
  tree: [
    blob("README.md"),
    blob("package.json"),
    { path: "src", mode: "040000", type: "tree", sha: "t" },
    blob("src/index.ts"),
    blob("package-lock.json"),
    blob("link", 5, "120000"),
    { path: "other-repo", mode: "160000", type: "commit", sha: "c" },
  ],
};

/** A pretend GitHub: maps each path to the response it should give. */
function fakeGitHub(overrides: Record<string, () => Response> = {}) {
  const routes: Record<string, () => Response> = {
    "/repos/acme/demo": () => Response.json(INFO),
    "/repos/Acme/Demo/commits/HEAD": () => new Response(SHA),
    [`/repos/Acme/Demo/git/trees/${SHA}?recursive=1`]: () =>
      Response.json(TREE),
    "/repos/Acme/Demo/git/blobs/sha-README.md": () => new Response("# Demo"),
    "/repos/Acme/Demo/git/blobs/sha-package.json": () => new Response("{}"),
    "/repos/Acme/Demo/git/blobs/sha-src/index.ts": () => new Response("run()"),
    ...overrides,
  };
  const fake = vi.fn(async (url: string, _init?: RequestInit) => {
    const path = url.replace("https://api.github.com", "");
    return routes[path]?.() ?? new Response("Not Found", { status: 404 });
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

function memoryCache(): Cache & { saved: Map<string, unknown> } {
  const saved = new Map<string, unknown>();
  return {
    saved,
    get: async (key) => saved.get(key) ?? null,
    set: async (key, value) => void saved.set(key, value),
  };
}

const target = { owner: "acme", repo: "demo" };

async function getError(cache = memoryCache()): Promise<AppError> {
  const error = await loadRepo(target, cache).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("loading a repo", () => {
  it("returns the tree and the picked files", async () => {
    fakeGitHub();
    const { data, fromCache } = await loadRepo(target, memoryCache());
    expect(fromCache).toBe(false);
    expect(data).toEqual({
      owner: "Acme",
      repo: "Demo",
      commit: SHA,
      entries: [
        { path: "README.md", type: "file", size: 10 },
        { path: "package.json", type: "file", size: 10 },
        { path: "src", type: "folder", size: 0 },
        { path: "src/index.ts", type: "file", size: 10 },
        { path: "package-lock.json", type: "file", size: 10 },
      ],
      files: [
        { path: "README.md", reason: "README", content: "# Demo", isCut: false },
        {
          path: "package.json",
          reason: "Config file",
          content: "{}",
          isCut: false,
        },
        {
          path: "src/index.ts",
          reason: expect.stringContaining("Entry point"),
          content: "run()",
          isCut: false,
        },
      ],
    });
  });

  it("uses the cache the second time, with only two requests", async () => {
    const github = fakeGitHub();
    const cache = memoryCache();
    const first = await loadRepo(target, cache);
    github.mockClear();
    const second = await loadRepo(target, cache);
    expect(second).toEqual({ data: first.data, fromCache: true });
    expect(github).toHaveBeenCalledTimes(2);
  });

  it("needs no requests for a commit that is already saved", async () => {
    const github = fakeGitHub();
    const cache = memoryCache();
    const { data } = await loadRepo(target, cache);
    github.mockClear();
    const saved = { owner: "Acme", repo: "Demo", commit: SHA };
    expect(await loadRepo(saved, cache)).toEqual({ data, fromCache: true });
    expect(github).not.toHaveBeenCalled();

    // An unknown commit falls back to asking GitHub for the latest one.
    await loadRepo({ ...target, commit: "unknown" }, cache);
    expect(github).toHaveBeenCalledTimes(2);
  });

  it("fetches again when there is a new commit", async () => {
    fakeGitHub();
    const cache = memoryCache();
    await loadRepo(target, cache);
    fakeGitHub({
      "/repos/Acme/Demo/commits/HEAD": () => new Response("new"),
      "/repos/Acme/Demo/git/trees/new?recursive=1": () => Response.json(TREE),
    });
    const { data, fromCache } = await loadRepo(target, cache);
    expect([data.commit, fromCache]).toEqual(["new", false]);
  });

  it("ignores saved data with the wrong shape", async () => {
    fakeGitHub();
    const cache = memoryCache();
    await loadRepo(target, cache);
    for (const key of cache.saved.keys()) cache.saved.set(key, { old: true });
    expect((await loadRepo(target, cache)).fromCache).toBe(false);
  });

  it("cuts long files without leaving a broken character", async () => {
    fakeGitHub({
      "/repos/Acme/Demo/git/blobs/sha-README.md": () =>
        new Response("a" + "é".repeat(15_000)),
    });
    const { data } = await loadRepo(target, memoryCache());
    expect(data.files[0].isCut).toBe(true);
    expect(data.files[0].content).toBe("a" + "é".repeat(9_999));
  });

  it("leaves out a file that turns out to be binary", async () => {
    fakeGitHub({
      "/repos/Acme/Demo/git/blobs/sha-src/index.ts": () =>
        new Response(new Uint8Array([72, 0, 105])),
    });
    const { data } = await loadRepo(target, memoryCache());
    expect(data.files.map((file) => file.path)).toEqual([
      "README.md",
      "package.json",
    ]);
  });

  it("sends the token only when there is one", async () => {
    const sentAuth = (github: ReturnType<typeof fakeGitHub>) =>
      new Headers(github.mock.calls[0][1]?.headers).get("authorization");

    const without = fakeGitHub();
    await loadRepo(target, memoryCache());
    expect(sentAuth(without)).toBeNull();

    vi.stubEnv("GITHUB_TOKEN", "test-token");
    const withToken = fakeGitHub();
    await loadRepo(target, memoryCache());
    expect(sentAuth(withToken)).toBe("Bearer test-token");
  });
});

describe("errors", () => {
  const atRepo = (make: () => Response) =>
    fakeGitHub({ "/repos/acme/demo": make });

  it("reports a missing repo", async () => {
    atRepo(() => new Response("", { status: 404 }));
    expect((await getError()).code).toBe("not_found");
  });

  it("refuses a private repo that the token can see", async () => {
    const github = atRepo(() => Response.json({ ...INFO, private: true }));
    expect((await getError()).code).toBe("not_found");
    expect(github).toHaveBeenCalledOnce();
  });

  it("reports an empty repo", async () => {
    fakeGitHub({
      "/repos/Acme/Demo/commits/HEAD": () => new Response("", { status: 409 }),
    });
    expect((await getError()).code).toBe("empty_repo");
  });

  it("reports a repo that is too large, and saves nothing", async () => {
    fakeGitHub({
      [`/repos/Acme/Demo/git/trees/${SHA}?recursive=1`]: () =>
        Response.json({ ...TREE, truncated: true }),
    });
    const cache = memoryCache();
    expect((await getError(cache)).code).toBe("too_large");
    expect(cache.saved.size).toBe(0);
  });

  it("reports the hourly limit and when it resets", async () => {
    atRepo(
      () =>
        new Response("", {
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": "1800000000",
          },
        }),
    );
    const error = await getError();
    expect(error.code).toBe("rate_limited");
    expect(error.retryAt).toEqual(new Date(1_800_000_000_000));
    expect(error.message).toContain("GITHUB_TOKEN");
  });

  it("stops before downloading when too few requests are left", async () => {
    const github = fakeGitHub({
      [`/repos/Acme/Demo/git/trees/${SHA}?recursive=1`]: () =>
        Response.json(TREE, {
          headers: {
            "x-ratelimit-remaining": "2",
            "x-ratelimit-reset": "1800000000",
          },
        }),
    });
    const error = await getError();
    expect(error.code).toBe("rate_limited");
    expect(error.message).toContain("needs 3 more GitHub requests, but only 2");
    expect(error.retryAt).toEqual(new Date(1_800_000_000_000));
    expect(github).toHaveBeenCalledTimes(3);
  });

  it("tells other 403 answers apart from the rate limit", async () => {
    atRepo(() => new Response("secondary rate limit", { status: 403 }));
    expect((await getError()).code).toBe("rate_limited");
    atRepo(() => new Response("blocked", { status: 403 }));
    expect((await getError()).code).toBe("unavailable");
  });

  it("reports a bad token", async () => {
    atRepo(() => new Response("", { status: 401 }));
    expect((await getError()).code).toBe("bad_token");
  });

  it("tries again when the connection drops", async () => {
    const github = fakeGitHub();
    github.mockRejectedValueOnce(new TypeError("connection reset"));
    github.mockRejectedValueOnce(new TypeError("connection reset"));
    const { data } = await loadRepo(target, memoryCache());
    expect(data.files).toHaveLength(3);
  });

  it("reports network trouble and answers it can't read", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    expect((await getError()).code).toBe("unavailable");
    atRepo(() => new Response("<html>"));
    expect((await getError()).code).toBe("unavailable");
  });
});
