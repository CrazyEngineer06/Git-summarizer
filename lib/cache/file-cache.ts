import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Cache } from "./types";

/** Saves each value as a JSON file in one folder. */
export class FileCache implements Cache {
  constructor(private readonly folder: string) {}

  async get(key: string): Promise<unknown | null> {
    let text: string;
    try {
      text = await readFile(this.filePath(key), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    return JSON.parse(text);
  }

  async set(key: string, value: unknown): Promise<void> {
    await mkdir(this.folder, { recursive: true });

    // Write to a temporary file, then rename it. If the app stops halfway,
    // the real file is never left half-written.
    const target = this.filePath(key);
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(value), "utf8");
      await rename(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  // Keys contain characters like "/" and ":" that file names can't. Hashing
  // gives a safe name and means a key can never point outside the folder.
  private filePath(key: string): string {
    const name = createHash("sha256").update(key).digest("hex");
    return path.join(this.folder, `${name}.json`);
  }
}
