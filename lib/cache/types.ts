/**
 * Everything the app is allowed to know about the cache. A database version
 * only has to provide these two operations.
 */
export interface Cache {
  /** Returns null when nothing is saved. Callers must check the value's shape. */
  get(key: string): Promise<unknown | null>;
  set(key: string, value: unknown): Promise<void>;
}
