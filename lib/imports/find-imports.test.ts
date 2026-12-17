import { describe, expect, it } from "vitest";
import type { RepoEntry, RepoFile } from "../github/repo-data";
import { findImports } from "./find-imports";
import { maskCode } from "./mask-code";

/**
 * Builds a small repo. Files with text were "downloaded"; files with null
 * exist on GitHub, but we never read them.
 */
function report(repo: Record<string, string | null>) {
  const folders = new Set<string>();
  for (const path of Object.keys(repo)) {
    const parts = path.split("/").slice(0, -1);
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
  }
  const entries: RepoEntry[] = [
    ...[...folders].map((path) => ({ path, type: "folder" as const, size: 0 })),
    ...Object.keys(repo).map((path) => ({
      path,
      type: "file" as const,
      size: 1,
    })),
  ];
  const files: RepoFile[] = Object.entries(repo).flatMap(([path, content]) =>
    content === null ? [] : [{ path, content, reason: "", isCut: false }],
  );
  return findImports(files, entries);
}

const links = (repo: Record<string, string | null>) =>
  report(repo).links.map((link) => `${link.from} -> ${link.to}`);

describe("JavaScript and TypeScript", () => {
  it("finds every way to import a file", () => {
    expect(
      links({
        "src/a.ts": [
          `import x from "./one";`,
          `import type { Y } from './two';`,
          `import {\n  a,\n  b,\n} from "./three";`,
          `import "./four.css";`,
          `export * from "./five";`,
          `export { z } from "../lib";`,
          `const six = require("./six");`,
          `const seven = await import(/* note */ "./seven");`,
        ].join("\n"),
        "src/one.ts": null,
        "src/two.tsx": null,
        "src/three/index.js": null,
        "src/four.css": null,
        "src/five.mjs": null,
        "lib/index.ts": null,
        "src/six.json": null,
        "src/seven.vue": null,
      }),
    ).toEqual([
      "src/a.ts -> src/one.ts",
      "src/a.ts -> src/two.tsx",
      "src/a.ts -> src/three/index.js",
      "src/a.ts -> src/four.css",
      "src/a.ts -> src/five.mjs",
      "src/a.ts -> lib/index.ts",
      "src/a.ts -> src/six.json",
      "src/a.ts -> src/seven.vue",
    ]);
  });

  it("ignores packages, missing files, comments and text", () => {
    expect(
      links({
        "a.ts": [
          `import React from "react";`,
          `import gone from "./gone";`,
          `import up from "../../outside";`,
          `// import b from "./b";`,
          `/* import b from "./b"; */`,
          "const text = `\nimport b from './b';\n`;",
          `const help = "use require('./b')";`,
          `foo.require("./b");`,
        ].join("\n"),
        "b.ts": null,
        "react.ts": null,
      }),
    ).toEqual([]);
  });

  it("isn't confused by quotes in regular expressions or apostrophes", () => {
    expect(
      links({
        "a.jsx": [
          "const quotes = /[`'\"]/g;",
          "function f(s) { return /`/.test(s); }",
          "const el = <p>Don't</p>;",
          `const b = require("./b");`,
        ].join("\n"),
        "b.js": null,
      }),
    ).toEqual(["a.jsx -> b.js"]);
  });

  it("finds the TypeScript file behind a .js import", () => {
    expect(
      links({ "a.ts": `import { b } from "./b.js";`, "b.ts": null }),
    ).toEqual(["a.ts -> b.ts"]);
  });

  it("uses the shortcuts in tsconfig.json, even with comments in it", () => {
    expect(
      links({
        "web/tsconfig.json": `{
          // Shortcuts
          "compilerOptions": {
            "paths": { "@/*": ["./src/*"], "config": ["./settings.ts"], },
          },
        }`,
        "web/app/page.tsx": `
          import { db } from "@/lib/db";
          import config from "config";
          import other from "configs";
        `,
        "web/src/lib/db.ts": null,
        "web/settings.ts": null,
        "other/page.tsx": `import { db } from "@/lib/db";`,
      }),
    ).toEqual([
      "web/app/page.tsx -> web/src/lib/db.ts",
      "web/app/page.tsx -> web/settings.ts",
    ]);
  });

  it("links packages that live in the same repo", () => {
    expect(
      links({
        "packages/ui/package.json": `{ "name": "@acme/ui" }`,
        "packages/ui/src/button.tsx": null,
        "apps/web/page.tsx": `
          import * as ui from "@acme/ui";
          import { Button } from "@acme/ui/button";
          import x from "@acme/ui-kit";
        `,
      }),
    ).toEqual([
      "apps/web/page.tsx -> packages/ui",
      "apps/web/page.tsx -> packages/ui/src/button.tsx",
    ]);
  });

  it("reports the line of the import", () => {
    const { links } = report({
      "a.ts": `export interface A {\n  b: string\n}\nimport b from "./b";`,
      "b.ts": null,
    });
    expect(links).toEqual([
      { from: "a.ts", to: "b.ts", toType: "file", line: 4 },
    ]);
  });
});

describe("Python", () => {
  it("finds absolute and relative imports", () => {
    expect(
      links({
        "backend/app/__init__.py": null,
        "backend/app/main.py": [
          "import app.config, os",
          "import app.db as database",
          "from app.api import (",
          "    items,  # a comment",
          "    users as u,",
          ")",
          "from app.models import Item",
        ].join("\n"),
        "backend/app/config.py": null,
        "backend/app/db.py": null,
        "backend/app/models.py": null,
        "backend/app/api/__init__.py": null,
        "backend/app/api/items.py": "from ..models import Item\nfrom . import users",
        "backend/app/api/users.py": null,
      }),
    ).toEqual([
      "backend/app/api/items.py -> backend/app/models.py",
      "backend/app/api/items.py -> backend/app/api/users.py",
      "backend/app/main.py -> backend/app/config.py",
      "backend/app/main.py -> backend/app/db.py",
      "backend/app/main.py -> backend/app/api/items.py",
      "backend/app/main.py -> backend/app/api/users.py",
      "backend/app/main.py -> backend/app/models.py",
    ]);
  });

  it("links a name defined in a package to its __init__.py", () => {
    expect(
      links({
        "tests/test_app.py": "from shop import create_app",
        "src/shop/__init__.py": null,
      }),
    ).toEqual(["tests/test_app.py -> src/shop/__init__.py"]);
  });

  it("ignores Python's own modules, packages and text", () => {
    expect(
      links({
        "app/logging.py": null,
        "app/flask.py": null,
        "app/__init__.py": null,
        "app/main.py": [
          "import logging",
          "from flask import Flask",
          '"""',
          "from app import logging",
          '"""',
          "# import app.logging",
        ].join("\n"),
      }),
    ).toEqual([]);
  });
});

describe("Java", () => {
  it("finds classes, inner classes, static members and packages", () => {
    expect(
      links({
        "src/main/java/com/acme/App.java": [
          "package com.acme;",
          "import java.util.List;",
          "import com.acme.order.Order;",
          "import com.acme.order.Cart.Item;",
          "import static com.acme.util.Money.format;",
          "import static com.acme.util.Dates.*;",
          "import com.acme.user.*;",
          "// import com.acme.Hidden;",
        ].join("\n"),
        "src/main/java/com/acme/Hidden.java": null,
        "src/main/java/com/acme/order/Order.java": null,
        "src/main/java/com/acme/order/Cart.java": null,
        "src/main/java/com/acme/util/Money.java": null,
        "src/main/java/com/acme/util/Dates.java": null,
        "src/main/java/com/acme/user/User.java": null,
      }),
    ).toEqual([
      "src/main/java/com/acme/App.java -> src/main/java/com/acme/order/Order.java",
      "src/main/java/com/acme/App.java -> src/main/java/com/acme/order/Cart.java",
      "src/main/java/com/acme/App.java -> src/main/java/com/acme/util/Money.java",
      "src/main/java/com/acme/App.java -> src/main/java/com/acme/util/Dates.java",
      "src/main/java/com/acme/App.java -> src/main/java/com/acme/user",
    ]);
  });

  it("learns the source folder from package lines in other layouts", () => {
    expect(
      links({
        "java/code/com/acme/App.java":
          "package com.acme;\nimport com.acme.db.Store;",
        "java/code/com/acme/db/Store.java": null,
        // Same ending, but not where package names start.
        "old/x/com/acme/db/Store.java": null,
      }),
    ).toEqual([
      "java/code/com/acme/App.java -> java/code/com/acme/db/Store.java",
    ]);
  });
});

describe("Go", () => {
  it("links to folders inside the module", () => {
    expect(
      links({
        "go.mod": "module github.com/acme/shop\n\ngo 1.24",
        "cmd/main.go": [
          "package main",
          "import (",
          '  "fmt"',
          '  db "github.com/acme/shop/internal/db"',
          '  // "github.com/acme/shop/old"',
          '  "github.com/acme/shop-tools/x"',
          '  "github.com/acme/shop/docs"',
          ")",
          'import "github.com/acme/shop"',
        ].join("\n"),
        "shop.go": null,
        "internal/db/db.go": null,
        "old/old.go": null,
        "docs/readme.md": null,
      }),
      // "" is the top folder, where shop.go is.
    ).toEqual(["cmd/main.go -> internal/db", "cmd/main.go -> "]);
  });
});

describe("C#", () => {
  it("links namespaces to folders through project files", () => {
    expect(
      links({
        "src/Web/Web.csproj":
          "<Project><RootNamespace>Acme.Web</RootNamespace></Project>",
        "src/Acme.Core/Acme.Core.csproj": "<Project />",
        "src/Web/Program.cs": [
          "using System.Text;",
          "using Acme.Core.Orders;",
          "global using Acme.Web.Pages;",
          "using static Acme.Core.Money;",
          "using Cart = Acme.Core.Orders.Cart;",
          "// using Acme.Core.Old;",
          "using (var file = Open()) { }",
        ].join("\n"),
        "src/Web/Pages/Home.cs": null,
        "src/Acme.Core/Money.cs": null,
        "src/Acme.Core/Orders/Cart.cs": null,
        "src/Acme.Core/Old/Old.cs": null,
      }),
    ).toEqual([
      "src/Web/Program.cs -> src/Acme.Core/Orders",
      "src/Web/Program.cs -> src/Web/Pages",
      "src/Web/Program.cs -> src/Acme.Core/Money.cs",
      "src/Web/Program.cs -> src/Acme.Core/Orders/Cart.cs",
    ]);
  });

  it("learns from namespaces, but not from borrowed ones", () => {
    expect(
      links({
        "src/Web/Setup.cs":
          "using Shop.Data.Models;\nnamespace Microsoft.Extensions.Hosting;",
        "src/Web/Pages/Home.cs":
          "using Microsoft.Extensions.Hosting;\nnamespace Shop.Web.Pages;",
        "src/Data/Models/Item.cs": null,
      }),
    ).toEqual(["src/Web/Setup.cs -> src/Data/Models"]);
  });
});

describe("the report", () => {
  it("names languages it can't check", () => {
    const result = report({
      "app.rb": `require_relative "lib/user"`,
      "lib/user.rb": null,
      "lib.rs": "mod user;",
      "README.md": `import x from "./app.rb"`,
    });
    expect(result).toEqual({ links: [], uncheckedLanguages: ["Ruby", "Rust"] });
  });

  it("lists a link once and never links a file to itself", () => {
    const { links } = report({
      "a.ts": `import a from "./a";\nimport b from "./b";\nimport "./b";`,
      "b.ts": null,
    });
    expect(links).toEqual([
      { from: "a.ts", to: "b.ts", toType: "file", line: 2 },
    ]);
  });

  it("stays fast on awkward input", () => {
    const start = performance.now();
    report({
      "a.ts": "import ".repeat(2_800),
      "b.ts": "import a\n".repeat(2_200),
      "c.ts": "\n".repeat(20_000),
      "d.ts": "import(".repeat(2_800),
      "e.py": "from a import b,".repeat(1_250),
      "f.go": "import (\n".repeat(2_200),
      "g.ts": "export {".repeat(2_500),
      "tsconfig.json": ",".repeat(20_000),
    });
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("masking code", () => {
  it("keeps every position the same", () => {
    const code = `a = "x//y"; // note\nb = 'it\\'s'; /* two\nlines */ c`;
    const masked = maskCode(code, "js");
    expect(masked).toBe(
      `a = "    ";        \nb = '     ';       \n         c`,
    );
    expect(masked).toHaveLength(code.length);
  });

  it("handles strings where a backslash is a normal character", () => {
    expect(maskCode(`x = @"C:\\"; using A;`, "csharp")).toBe(
      `x = @"   "; using A;`,
    );
  });
});
