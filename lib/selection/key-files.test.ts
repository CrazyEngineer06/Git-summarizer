import { expect, it } from "vitest";
import { findConfigFiles, findReadme } from "./key-files";
import type { RepoEntry } from "../github/repo-data";

const files = (...paths: string[]): RepoEntry[] =>
  paths.map((path) => ({ path, type: "file", size: 100 }));

it("prefers a top-level Markdown README", () => {
  expect(
    findReadme(
      files("docs/README.md", "README.rst", "README.md", "a/README.md"),
    ),
  ).toBe("README.md");
});

it("falls back to the docs folder, then to nothing", () => {
  expect(findReadme(files("docs/readme.md", "src/README.md"))).toBe(
    "docs/readme.md",
  );
  expect(findReadme(files("src/README.md"))).toBeNull();
});

it("finds config files nearest the top first", () => {
  expect(
    findConfigFiles(
      files(
        "src/App/App.csproj",
        "web/package.json",
        "go.mod",
        "package.json",
        "a/b/c/package.json",
        "package.json.bak",
        ".env",
      ),
    ),
  ).toEqual([
    "package.json",
    "go.mod",
    "web/package.json",
    "src/App/App.csproj",
  ]);
});

it("ignores folders and stops at ten files", () => {
  expect(findConfigFiles([{ path: "Makefile", type: "folder", size: 0 }])).toEqual([]);
  const many = Array.from({ length: 15 }, (_, i) => `p${i}/package.json`);
  expect(findConfigFiles(files(...many))).toHaveLength(10);
});
