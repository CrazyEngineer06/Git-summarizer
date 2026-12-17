import "server-only";
import path from "node:path";
import { FailSafeCache } from "./fail-safe-cache";
import { FileCache } from "./file-cache";
import type { Cache } from "./types";

// The one place that chooses where cached data lives. To use a database,
// replace FileCache here with a class that implements Cache.
export const cache: Cache = new FailSafeCache(
  new FileCache(path.join(process.cwd(), ".cache")),
);
