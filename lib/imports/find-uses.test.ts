import { expect, it } from "vitest";
import { findImports } from "./find-imports";
import { findUses } from "./find-uses";

/** Uses as text: "a.go:3 -> b.go". */
function uses(code: Record<string, string>): string[] {
  const files = Object.entries(code).map(([path, content]) => ({
    path,
    content,
    reason: "",
    isCut: false,
  }));
  const folders = new Set(
    files.flatMap(({ path }) => {
      const parts = path.split("/").slice(0, -1);
      return parts.map((_part, i) => parts.slice(0, i + 1).join("/"));
    }),
  );
  const entries = [
    ...files.map(({ path }) => ({ path, type: "file" as const, size: 1 })),
    ...[...folders].map((path) => ({ path, type: "folder" as const, size: 0 })),
  ];
  const { links } = findImports(files, entries);
  return findUses(files, links).map((l) => `${l.from}:${l.line} -> ${l.to}`);
}

it("finds Go types and functions, in one folder and across packages", () => {
  expect(
    uses({
      "go.mod": "module acme.dev/app",
      "app.go": `package app\n// Render is in another file.\nimport "acme.dev/app/render"\nvar c Context\nfunc (c *App) XML() { http.XML() }\nvar r = render.JSON{}`,
      "context.go": "package app\ntype Context struct {}\nfunc (c *Context) JSON() {}",
      "other.go": "package app\nvar text = \"Context\"",
      "render/json.go": "package render\ntype JSON struct {}",
      "render/xml.go": "package render\ntype XML struct {}",
    }),
  ).toEqual(["app.go:4 -> context.go", "app.go:6 -> render/json.go"]);
});

it("finds Java classes in the same package", () => {
  expect(
    uses({
      "shop/Cart.java": "package shop;\nclass Cart {\n  Price total;\n}",
      "shop/Price.java": "package shop;\nrecord Price(int cents) {}",
      "bank/Price.java": "package bank;\nclass Price {}",
    }),
  ).toEqual(["shop/Cart.java:3 -> shop/Price.java"]);
});

it("finds C# classes through a using line, and extension methods", () => {
  expect(
    uses({
      "src/Web/Api.cs":
        "using Acme.Domain;\nnamespace Acme.Web;\nclass Api { Order order; }\n",
      "src/Web/Program.cs": "namespace Acme.Web;\nbuilder.AddOrders();",
      "src/Domain/Order.cs": "namespace Acme.Domain;\npublic class Order {}",
      "src/Domain/Setup.cs":
        "namespace Acme.Domain;\npublic static class Setup {\n  public static void AddOrders(this IBuilder b) {}\n}",
    }),
  ).toEqual([
    "src/Web/Api.cs:3 -> src/Domain/Order.cs",
    "src/Web/Program.cs:2 -> src/Domain/Setup.cs",
  ]);
});

it("ignores a name that two files in a folder define", () => {
  expect(
    uses({
      "a.go": "package a\nvar x = helper()",
      "b.go": "package a\nfunc helper() {}",
      "c.go": "package a\nfunc helper() {}",
    }),
  ).toEqual([]);
});
