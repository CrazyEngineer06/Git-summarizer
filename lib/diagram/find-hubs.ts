import type { ImportLink } from "../imports/types";
import { parentOf } from "../imports/repo-paths";

const MAX_HUBS = 20;
const MIN_USERS = 2;

export type Hub = { path: string; users: number };

/**
 * The files and folders that the most other files import. Without them, the
 * parts of a diagram have nothing in common and stand apart.
 */
export function findHubs(links: ImportLink[]): Hub[] {
  const users = new Map<string, Set<string>>();
  const add = (path: string, from: string) =>
    users.set(path, (users.get(path) ?? new Set()).add(from));

  for (const { from, to, toType } of links) {
    add(to, from);
    // Also count the folder, for code from outside it. Ten pages that each
    // use another button still all use the "components" folder.
    const folder = toType === "file" ? parentOf(to) : "";
    if (folder !== "" && !from.startsWith(`${folder}/`)) add(folder, from);
  }
  return [...users]
    .map(([path, from]) => ({ path, users: from.size }))
    .filter((hub) => hub.users >= MIN_USERS)
    .sort((a, b) => b.users - a.users || (a.path < b.path ? -1 : 1))
    .slice(0, MAX_HUBS);
}
