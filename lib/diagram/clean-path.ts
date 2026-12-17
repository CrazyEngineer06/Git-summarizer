/** "./src/" and "src" are the same folder, and "." is the top one. */
export function cleanPath(path: string): string {
  return path
    .trim()
    .replace(/^(\.?\/)+/, "")
    .replace(/\/+$/, "")
    .replace(/^\.$/, "");
}
