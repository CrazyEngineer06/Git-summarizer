import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FailSafeCache } from "./fail-safe-cache";
import { FileCache } from "./file-cache";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "repo-cache-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

describe("FileCache", () => {
  it("returns null when nothing is saved", async () => {
    expect(await new FileCache(folder).get("missing")).toBeNull();
  });

  it("gives back what was saved, and replaces it", async () => {
    const cache = new FileCache(folder);
    await cache.set("a", { n: 1 });
    await cache.set("a", { n: 2 });
    await cache.set("b", { n: 3 });
    expect(await cache.get("a")).toEqual({ n: 2 });
    expect(await cache.get("b")).toEqual({ n: 3 });
  });

  it("keeps odd keys inside its folder and leaves no temporary files", async () => {
    await new FileCache(folder).set("../../escape:x/y", 1);
    expect(await readdir(folder)).toEqual([
      expect.stringMatching(/^[0-9a-f]{64}\.json$/),
    ]);
  });
});

describe("FailSafeCache", () => {
  it("treats a damaged file as not saved", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const files = new FileCache(folder);
    await files.set("a", 1);
    const [name] = await readdir(folder);
    await writeFile(path.join(folder, name), "{ broken");

    expect(await new FailSafeCache(files).get("a")).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it("carries on when saving fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = {
      get: async () => null,
      set: async () => {
        throw new Error("disk full");
      },
    };
    await expect(
      new FailSafeCache(broken).set("a", 1),
    ).resolves.toBeUndefined();
  });
});
