export type SkipReason =
  | "Dependencies"
  | "Build output or generated code"
  | "Lock files"
  | "Images, fonts and other binary files"
  | "May contain secrets"
  | "Empty or very large files"
  | "Not needed to understand the code";

// Larger files are almost always data or generated code.
export const MAX_USEFUL_BYTES = 1_000_000;

const DEPENDENCY_FOLDERS = new Set([
  "node_modules",
  "bower_components",
  "vendor",
  "third_party",
  "site-packages",
  ".venv",
  "venv",
  "pods",
]);

const OUTPUT_FOLDERS = new Set([
  "dist",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".cache",
  ".gradle",
  "coverage",
  "__pycache__",
]);
// People also use these names for normal code, as in
// "src/main/java/com/acme/build". So they only count outside a src folder.
const POSSIBLE_OUTPUT_FOLDERS = new Set(["build", "out", "target", "obj"]);

const LOCK_FILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "deno.lock",
  "poetry.lock",
  "pipfile.lock",
  "uv.lock",
  "pdm.lock",
  "go.sum",
  "go.work.sum",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  "packages.lock.json",
  "gradle.lockfile",
]);

const GENERATED =
  /(\.min\.(js|css)|\.bundle\.js|\.map|\.snap|\.(gen|generated)\.\w+|\.pb\.go|_pb2(_grpc)?\.py|\.g\.cs|\.designer\.cs)$/;

const SECRETS =
  /^(\.env(\..+)?|.*\.(pem|key|pfx|p12|keystore|jks)|id_(rsa|dsa|ecdsa|ed25519))$/;
const SECRET_TEMPLATE = /^\.env\.(example|sample|template)$/;

const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|svg|psd|woff2?|ttf|otf|eot|mp[34]|wav|ogg|webm|mov|avi|pdf|docx?|xlsx?|pptx?|zip|tar|gz|tgz|bz2|xz|7z|rar|jar|war|class|exe|dll|so|dylib|a|o|lib|pdb|pyc|wasm|bin|dat|db|sqlite3?|onnx|pt|pkl|npy|parquet)$/;

/** Says why a file should never be sent to the LLM, or null to keep it. */
export function getSkipReason(path: string, size: number): SkipReason | null {
  const folders = path.toLowerCase().split("/");
  const name = folders.pop() ?? "";

  if (folders.some((folder) => DEPENDENCY_FOLDERS.has(folder))) {
    return "Dependencies";
  }
  const isOutput =
    folders.some((folder) => OUTPUT_FOLDERS.has(folder)) ||
    (!folders.includes("src") &&
      folders.some((folder) => POSSIBLE_OUTPUT_FOLDERS.has(folder)));
  if (isOutput || GENERATED.test(name)) {
    return "Build output or generated code";
  }
  if (LOCK_FILES.has(name)) return "Lock files";
  if (SECRETS.test(name) && !SECRET_TEMPLATE.test(name)) {
    return "May contain secrets";
  }
  if (BINARY.test(name)) return "Images, fonts and other binary files";
  if (size === 0 || size > MAX_USEFUL_BYTES) return "Empty or very large files";
  return null;
}
