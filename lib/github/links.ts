/** The GitHub page of a file or folder, at the exact commit we analyzed. */
export function githubLink(
  source: { owner: string; repo: string; commit: string },
  type: "file" | "folder",
  path: string,
): string {
  // Encode each part, because names can contain characters like "#" or "?".
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const view = type === "file" ? "blob" : "tree";
  return `https://github.com/${source.owner}/${source.repo}/${view}/${source.commit}/${encodedPath}`;
}
