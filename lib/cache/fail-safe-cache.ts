import type { Cache } from "./types";

/**
 * Wraps any cache so that a failure is logged instead of breaking the app.
 * The cache only makes things faster, so losing it should never be fatal.
 */
export class FailSafeCache implements Cache {
  constructor(private readonly inner: Cache) {}

  async get(key: string): Promise<unknown | null> {
    try {
      return await this.inner.get(key);
    } catch (error) {
      console.warn(`[cache] could not read ${key}:`, error);
      return null;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    try {
      await this.inner.set(key, value);
    } catch (error) {
      console.warn(`[cache] could not save ${key}:`, error);
    }
  }
}
