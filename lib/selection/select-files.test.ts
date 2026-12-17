import { describe, expect, it } from "vitest";
import type { RepoEntry } from "../github/repo-data";
import { scoreFile } from "./score-file";
import {
  MAX_FILES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  selectFiles,
} from "./select-files";
import { getSkipReason } from "./skip-rules";

const file = (path: string, size = 100): RepoEntry => ({
  path,
  type: "file",
  size,
});
const many = (amount: number, name: (i: number) => string, size = 100) =>
  Array.from({ length: amount }, (_, i) => file(name(i), size));
const pickedPaths = (entries: RepoEntry[]) =>
  selectFiles(entries).picked.map((picked) => picked.path);

describe("skip rules", () => {
  it.each([
    ["node_modules/react/index.js", "Dependencies"],
    ["vendor/github.com/x/y.go", "Dependencies"],
    ["web/dist/app.js", "Build output or generated code"],
    ["target/classes/App.java", "Build output or generated code"],
    ["public/jquery.min.js", "Build output or generated code"],
    ["api/user.pb.go", "Build output or generated code"],
    ["src/client/core.gen.ts", "Build output or generated code"],
    ["web/package-lock.json", "Lock files"],
    ["go.sum", "Lock files"],
    ["docs/Logo.PNG", "Images, fonts and other binary files"],
    [".env", "May contain secrets"],
    ["config/.env.production", "May contain secrets"],
    ["certs/server.key", "May contain secrets"],
  ])("skips %s", (path, reason) => {
    expect(getSkipReason(path, 100)).toBe(reason);
  });

  it.each([
    "src/index.ts",
    "src/main/java/com/acme/build/Plan.java",
    ".env.example",
    "lib/distance.py",
  ])("keeps %s", (path) => {
    expect(getSkipReason(path, 100)).toBeNull();
  });

  it("skips empty and very large files", () => {
    expect(getSkipReason("a.py", 0)).toBe("Empty or very large files");
    expect(getSkipReason("a.py", 2_000_000)).toBe("Empty or very large files");
  });
});

describe("scoring", () => {
  it.each([
    ["cmd/server/main.go", "Entry point"],
    ["src/Shop/Program.cs", "Entry point"],
    ["src/main/java/com/acme/shop/ShopApplication.java", "Entry point"],
    ["app/page.tsx", "Entry point"],
    ["src/components/button/index.ts", "Source code"],
    ["src/services/orders.py", "key folder: services"],
    ["lib/parser.ts", "Source code"],
    ["tests/main.py", "Test"],
    ["pkg/parser_test.go", "Test"],
    ["src/Shop.Tests/CartTests.cs", "Test"],
    ["examples/basic/index.js", "Example"],
    ["docs/guide.md", "Documentation"],
    ["src/Orders/Commands/CreateOrder/CreateOrder.cs", "key folder: Commands"],
    ["src/Orders/Commands/CreateOrder/CreateOrderValidator.cs", "Supporting"],
    ["src/domain/enums/Level.java", "Supporting"],
    ["templates/item/main.ts", "Example"],
  ])("describes %s as %s", (path, reason) => {
    expect(scoreFile(path)?.reason).toContain(reason);
  });

  it("ignores files that explain little", () => {
    expect(scoreFile("LICENSE")).toBeNull();
    expect(scoreFile("CHANGELOG.md")).toBeNull();
    expect(scoreFile("styles/site.css")).toBeNull();
    expect(scoreFile(".github/PULL_REQUEST_TEMPLATE.md")).toBeNull();
  });
});

describe("selecting files", () => {
  it("puts the README, config and entry points first, tests last", () => {
    expect(
      pickedPaths([
        file("tests/cart.test.ts"),
        file("src/cart.ts"),
        file("src/index.ts"),
        file("src/services/orders.ts"),
        file("package.json"),
        file("README.md"),
      ]),
    ).toEqual([
      "README.md",
      "package.json",
      "src/index.ts",
      "src/services/orders.ts",
      "src/cart.ts",
      "tests/cart.test.ts",
    ]);
  });

  it("prefers the bigger file when two rank the same", () => {
    expect(pickedPaths([file("auth.go", 500), file("gin.go", 9_000)])).toEqual([
      "gin.go",
      "auth.go",
    ]);
  });

  it("doesn't treat a test project's settings as main config", () => {
    const { picked } = selectFiles([
      file("tests/Unit/Unit.csproj"),
      file("src/Web/Web.csproj"),
    ]);
    expect(picked).toEqual([
      { path: "src/Web/Web.csproj", reason: "Config file" },
    ]);
  });

  it("stops at the file limit and reports the rest", () => {
    const result = selectFiles(many(60, (i) => `src/f${i}.ts`));
    expect(result.picked).toHaveLength(MAX_FILES);
    expect(result.leftOut).toHaveLength(60 - MAX_FILES);
  });

  it("stays within the total size, counting long files as cut", () => {
    const big = many(30, (i) => `src/f${i}.ts`, 500_000);
    expect(selectFiles(big).picked).toHaveLength(
      MAX_TOTAL_BYTES / MAX_FILE_BYTES,
    );
  });

  it("uses small files to fill space that a big one can't", () => {
    const paths = pickedPaths([
      ...many(14, (i) => `src/api/f${i}.ts`, 20_000),
      file("src/api/z-half.ts", 15_000),
      file("other/big.ts", 20_000),
      file("other/small.ts", 4_000),
    ]);
    expect(paths).toContain("other/small.ts");
  });

  it("doesn't let one big folder take every place", () => {
    const paths = pickedPaths([
      ...many(200, (i) => `src/services/s${i}.ts`),
      ...many(5, (i) => `src/cart/c${i}.ts`),
    ]);
    expect(paths.filter((path) => path.startsWith("src/cart/"))).toHaveLength(5);
  });

  it("gives the same result whatever order GitHub lists files in", () => {
    const entries = many(80, (i) => `src/${i % 7}/f${i}.ts`);
    expect(pickedPaths([...entries].reverse())).toEqual(pickedPaths(entries));
  });

  it("counts skipped files and ignores a dependency's package.json", () => {
    const result = selectFiles([
      file("node_modules/a/package.json"),
      file("node_modules/a/index.js"),
      file("yarn.lock"),
      file("main.go"),
    ]);
    expect(result.picked.map((picked) => picked.path)).toEqual(["main.go"]);
    expect(result.skipped).toEqual([
      { reason: "Dependencies", count: 2 },
      { reason: "Lock files", count: 1 },
    ]);
  });
});
