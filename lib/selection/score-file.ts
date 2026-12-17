export type Score = { points: number; reason: string };

const CODE =
  /\.([cm]?[jt]sx?|vue|svelte|astro|py|java|kts?|scala|groovy|go|cs|fs|vb|rs|rb|php|swift|dart|exs?|erl|hs|clj|lua|r|jl|c|h|cc|cpp|cxx|hpp|m|mm|sh|bash|ps1|sql|graphql|gql|proto|prisma|tf|cshtml|razor|ipynb)$/i;
const DOCS = /\.(md|mdx|rst|adoc)$/i;
const SETTINGS = /\.(json|jsonc|ya?ml|toml|xml|ini|cfg|properties|html?)$/i;
// Long, and they say little about how the code works now.
const UNHELPFUL =
  /^(changelog|changes|history|license|licence|code_of_conduct|security|authors|contributors)\b/i;

const TEST_FOLDER =
  /^(tests?|__tests__|__mocks__|specs?|e2e|testdata|fixtures|.+[.-]tests?)$/i;
const TEST_FILE =
  /(\.(test|spec)\.\w+|_test\.(go|py)|Tests?\.(java|kt|cs))$|^(test_.+|conftest)\.py$/;
const EXAMPLE_FOLDER = /^(examples?|samples?|demos?|docs?|benchmarks?|templates?)$/i;

// These names mean "the program starts here" wherever they are.
const ENTRY_ANYWHERE =
  /^(main\.(go|py|rs)|__main__\.py|manage\.py|(w|a)sgi\.py|Program\.cs|Startup\.cs|Main\.(java|kt)|.*Application\.(java|kt))$/;
// These are common names, so they only count near the top of the repo.
const ENTRY_NEAR_TOP =
  /^(index|main|app|server|cli|page|layout)\.([cm]?[jt]sx?|vue|svelte|py|rb|php|java)$/i;
const ENTRY_MAX_DEPTH = 2;

// Folder names that usually hold the main logic.
const KEY_FOLDER =
  /^(api|commands?|queries|features?|use-?cases?|routes?|routers?|controllers?|handlers?|endpoints?|services?|models?|entities|domain|core|store|db|database|repositor(y|ies)|middlewares?|cmd|internal)$/i;

// Small supporting pieces, such as a list of constants.
const SUPPORT_FOLDER =
  /^(enums?|constants?|exceptions?|errors?|events?|value-?objects?|dtos?|types?|icons?|ui)$/i;
const SUPPORT_FILE =
  /(Validator|Exception|Dto|DTO|Constants?|Enums?)\.(java|kt|cs|ts)$/;

function isTest(folders: string[], name: string): boolean {
  return (
    folders.some((folder) => TEST_FOLDER.test(folder)) || TEST_FILE.test(name)
  );
}

function isExample(folders: string[]): boolean {
  return folders.some((folder) => EXAMPLE_FOLDER.test(folder));
}

/** True for tests and examples, which support the project's main code. */
export function isTestOrExample(path: string): boolean {
  const folders = path.split("/");
  const name = folders.pop() ?? "";
  return isTest(folders, name) || isExample(folders);
}

/**
 * Guesses from its path how much a file explains about the project.
 * Returns null for files that aren't code, docs or settings.
 */
export function scoreFile(path: string): Score | null {
  const folders = path.split("/");
  const name = folders.pop() ?? "";
  const depth = folders.length;
  // Files near the top of a repo tend to matter more.
  const score = (points: number, reason: string): Score => ({
    points: points - Math.min(depth, 8) * 2,
    reason,
  });

  if (UNHELPFUL.test(name)) return null;
  if (!CODE.test(name)) {
    // Markdown in .github is mostly templates for issues and pull requests.
    if (DOCS.test(name) && folders[0] === ".github") return null;
    if (DOCS.test(name)) return score(30, "Documentation");
    if (SETTINGS.test(name)) return score(18, "Settings or data");
    return null;
  }

  if (isTest(folders, name)) return score(22, "Test");
  if (isExample(folders)) return score(26, "Example");
  const isEntry =
    ENTRY_ANYWHERE.test(name) ||
    (depth <= ENTRY_MAX_DEPTH && ENTRY_NEAR_TOP.test(name));
  if (isEntry) return score(100, "Entry point: the program likely starts here");

  // The closest folder says the most, as in "domain/enums".
  if (SUPPORT_FOLDER.test(folders.at(-1) ?? "") || SUPPORT_FILE.test(name)) {
    return score(45, "Supporting code");
  }
  const keyFolder = folders.findLast((folder) => KEY_FOLDER.test(folder));
  if (keyFolder) return score(75, `Code in a key folder: ${keyFolder}`);
  return score(60, "Source code");
}
