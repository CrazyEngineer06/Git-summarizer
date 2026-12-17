import { describe, expect, it } from "vitest";
import type { RepoData } from "../github/repo-data";
import { findImports } from "../imports/find-imports";
import { checkDiagram } from "./check-diagram";
import type { Diagram, DiagramDraft } from "./diagram-data";
import { findHubs } from "./find-hubs";
import { toMermaid } from "./to-mermaid";

const CODE: Record<string, string> = {
  "README.md": `The page calls fetch("/api/users") to get data.`,
  "web/page.tsx": [
    `import { format } from "../lib/format";`,
    `// await fetch("/api/old-address");`,
    `const users = await fetch("/api/users");`,
  ].join("\n"),
  "web/admin/panel.tsx": `import { db } from "../../lib/db";`,
  "api/users.ts": `import { db } from "../lib/db";`,
  "lib/db.ts": "export const db = connect();",
  "lib/format.ts": "export const format = String;",
};

const DATA: RepoData = {
  owner: "Acme",
  repo: "Demo",
  commit: "abc",
  entries: [
    ...["web", "web/admin", "api", "lib"].map((path) => ({
      path,
      type: "folder" as const,
      size: 0,
    })),
    ...Object.keys(CODE).map((path) => ({
      path,
      type: "file" as const,
      size: 1,
    })),
  ],
  files: Object.entries(CODE).map(([path, content]) => ({
    path,
    content,
    reason: "",
    isCut: false,
  })),
};
const { links } = findImports(DATA.files, DATA.entries);

const node = (path: string) => ({
  label: `The ${path}`,
  path,
  description: "",
  kind: "",
  shape: "code" as const,
  group: "",
});
const edge = (from: string, to: string, quote = "") => ({
  from,
  to,
  label: "uses",
  quote,
});
const check = (draft: DiagramDraft) => checkDiagram(draft, DATA, links);
/** As if the code had no imports, so that only quotes can prove anything. */
const checkQuotes = (draft: DiagramDraft) => checkDiagram(draft, DATA, []);

/** Arrows as text: "web -> lib (import web/page.tsx:1)". */
function arrows({ nodes, edges }: Diagram): string[] {
  const path = (id: string) => nodes.find((n) => n.id === id)?.path;
  return edges.map(
    ({ from, to, proof }) =>
      `${path(from)} -> ${path(to)} (${proof.kind} ${proof.file}:${proof.line})`,
  );
}

describe("checking parts", () => {
  it("keeps real files and folders and gives them our own ids", () => {
    const { nodes, rejected } = check({
      nodes: [node("./web/"), node("lib/db.ts"), node(".")],
      edges: [],
    });
    expect(nodes.map(({ id, path, type }) => [id, path, type])).toEqual([
      ["n0", "web", "folder"],
      ["n1", "lib/db.ts", "file"],
      ["n2", "", "folder"],
    ]);
    expect(rejected).toEqual([]);
  });

  it("rejects made-up and repeated parts, with their connections", () => {
    const { nodes, edges, rejected } = check({
      nodes: [node("web"), node("redis.ts"), node("web/")],
      edges: [edge("web", "redis.ts"), edge("web", "nowhere")],
    });
    expect(nodes).toHaveLength(1);
    expect(edges).toEqual([]);
    expect(rejected.map((r) => r.item)).toEqual([
      'Part "The redis.ts"',
      'Part "The web/"',
      'Connection "The web" to "redis.ts"',
      'Connection "The web" to "nowhere"',
    ]);
  });
});

describe("checking connections", () => {
  it("accepts an import between files inside two folders", () => {
    const diagram = check({
      nodes: [node("api"), node("lib")],
      edges: [edge("api", "lib"), edge("api", "lib")],
    });
    expect(arrows(diagram)).toEqual(["api -> lib (import api/users.ts:1)"]);
    expect(diagram.edges[0].proof.text).toBe(CODE["api/users.ts"]);
  });

  it("understands a file inside a part as the part", () => {
    const diagram = check({
      nodes: [node("web"), node("lib")],
      edges: [edge("web/page.tsx", "lib/format.ts")],
    });
    expect(arrows(diagram)).toEqual(["web -> lib (import web/page.tsx:1)"]);
    expect(diagram.edges[0].label).toBe("uses");
  });

  it("shows the whole import when it spans several lines", () => {
    const content = 'import {\n  db,\n} from "../lib/db";\nstart();';
    const files = [{ path: "api/users.ts", content, reason: "", isCut: false }];
    const diagram = checkDiagram(
      { nodes: [node("api"), node("lib")], edges: [edge("api", "lib")] },
      { ...DATA, files },
      findImports(files, DATA.entries).links,
    );
    expect(diagram.edges[0].proof.text).toBe('import { db, } from "../lib/db";');
  });

  it("rejects an arrow that points the wrong way", () => {
    const diagram = check({
      nodes: [node("api"), node("lib")],
      edges: [edge("lib", "api")],
    });
    expect(diagram.rejected).toHaveLength(1);
    // Only the direction that the code shows is left.
    expect(arrows(diagram)).toEqual(["api -> lib (import api/users.ts:1)"]);
  });

  it("gives a file to the closest part, not to every parent", () => {
    const draft = {
      nodes: [node("web"), node("web/admin"), node("lib/db.ts")],
      edges: [edge("web", "lib/db.ts"), edge("web/admin", "lib/db.ts")],
    };
    // Only web/admin/panel.tsx imports the database.
    expect(arrows(check(draft))).toEqual([
      "web/admin -> lib/db.ts (import web/admin/panel.tsx:1)",
    ]);
  });

  it("accepts a quoted line, ignoring differences in spacing", () => {
    const diagram = checkQuotes({
      nodes: [node("web"), node("api")],
      edges: [edge("web", "api", `  const users =  await fetch("/api/users");`)],
    });
    expect(arrows(diagram)).toEqual(["web -> api (quote web/page.tsx:3)"]);
  });

  it.each([
    ["isn't in the code", `await fetch("/api/orders")`],
    ["is only in a comment", `await fetch("/api/old-address");`],
    ["is in another part", "export const db = connect();"],
    ["is too short to mean anything", "await"],
  ])("rejects a quote that %s", (_name, quote) => {
    const { edges, rejected } = checkQuotes({
      nodes: [node("web"), node("api")],
      edges: [edge("web", "api", quote)],
    });
    expect(edges).toEqual([]);
    expect(rejected[0].reason).toContain("the line Gemini quoted");
  });

  it("rejects a real line that doesn't mention the other part", () => {
    const { edges } = check({
      nodes: [node("web"), node("lib/db.ts")],
      edges: [edge("web", "lib/db.ts", `fetch("/api/users")`)],
    });
    // Only web/admin/panel.tsx shows it, and by an import.
    expect(edges.map((e) => e.proof.kind)).toEqual(["import"]);
  });

  it("doesn't accept documentation as proof", () => {
    const { edges } = check({
      nodes: [node("README.md"), node("api")],
      edges: [edge("README.md", "api", `The page calls fetch("/api/users")`)],
    });
    expect(edges).toEqual([]);
  });

  it("prefers an import over a quote", () => {
    const diagram = check({
      nodes: [node("web"), node("lib/format.ts")],
      edges: [edge("web", "lib/format.ts", `fetch("/api/users")`)],
    });
    expect(diagram.edges[0].proof.kind).toBe("import");
  });
});

describe("parts that Gemini left out", () => {
  it("adds a real file that a connection points to", () => {
    const { nodes, edges } = check({
      nodes: [{ ...node("api"), group: "Server" }],
      edges: [edge("api", "lib/db.ts"), edge("api", "lib/made-up.ts")],
    });
    expect(nodes[1]).toMatchObject({
      id: "n1",
      label: "DB",
      path: "lib/db.ts",
      shape: "database",
      group: "Server",
    });
    expect(edges.map((e) => e.label)).toEqual(["uses"]);
  });

  it("only connects a helper to parts without another arrow", () => {
    const code: Record<string, string> = {
      "a.ts": `import { db } from "./db";\nimport { cn } from "./utils";`,
      "b.ts": `import { cn } from "./utils";`,
      "db.ts": "export const db = 1;",
      "utils.ts": "export const cn = 1;",
    };
    const files = Object.entries(code).map(([path, content]) => ({
      path, content, reason: "", isCut: false,
    }));
    const entries = files.map(({ path }) => ({
      path, type: "file" as const, size: 1,
    }));
    const diagram = checkDiagram(
      { nodes: Object.keys(code).map(node), edges: [] },
      { ...DATA, files, entries },
      findImports(files, entries).links,
    );
    expect(arrows(diagram)).toEqual([
      "a.ts -> db.ts (import a.ts:1)",
      "b.ts -> utils.ts (import b.ts:1)",
    ]);
  });

  it("adds a shared file that ties loose parts together", () => {
    const diagram = check({
      nodes: [node("api/users.ts"), node("web/admin")],
      edges: [],
    });
    expect(arrows(diagram)).toEqual([
      "api/users.ts -> lib/db.ts (import api/users.ts:1)",
      "web/admin -> lib/db.ts (import web/admin/panel.tsx:1)",
    ]);
  });
});

describe("connections that Gemini left out", () => {
  it("adds the imports we know about", () => {
    const diagram = check({
      nodes: [node("web"), node("web/admin"), node("api"), node("lib")],
      edges: [edge("api", "lib")],
    });
    expect(arrows(diagram)).toEqual([
      "api -> lib (import api/users.ts:1)",
      "web -> lib (import web/page.tsx:1)",
      "web/admin -> lib (import web/admin/panel.tsx:1)",
    ]);
    expect(diagram.edges[1].label).toBe("");
  });

  it("stops before the picture gets crowded", () => {
    // Every file imports every other one: 30 real connections.
    const names = ["a", "b", "c", "d", "e", "f"];
    const files = names.map((name) => ({
      path: `${name}.ts`,
      content: names.map((other) => `import "./${other}";`).join("\n"),
      reason: "",
      isCut: false,
    }));
    const entries = files.map(({ path }) => ({
      path,
      type: "file" as const,
      size: 1,
    }));
    const { edges } = checkDiagram(
      { nodes: files.map((file) => node(file.path)), edges: [] },
      { ...DATA, files, entries },
      findImports(files, entries).links,
    );
    expect(edges).toHaveLength(9);
  });

  it("finds an import through a file that isn't in the diagram", () => {
    const code: Record<string, string> = {
      "page.ts": `import { load } from "./hook";`,
      "hook.ts": `import { send } from "./client";`,
      "client.ts": "export const send = 1;",
    };
    const files = Object.entries(code).map(([path, content]) => ({
      path, content, reason: "", isCut: false,
    }));
    const entries = files.map(({ path }) => ({
      path, type: "file" as const, size: 1,
    }));
    const { edges } = checkDiagram(
      { nodes: [node("page.ts"), node("client.ts")], edges: [] },
      { ...DATA, files, entries },
      findImports(files, entries).links,
    );
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      from: "n0",
      to: "n1",
      proof: { kind: "import", file: "page.ts", line: 1, via: "hook.ts" },
    });
  });

  it("leaves out a part without arrows if enough others have one", () => {
    const { nodes, rejected } = check({
      nodes: ["web", "web/admin", "api", "lib", "README.md"].map(node),
      edges: [],
    });
    expect(nodes).toHaveLength(4);
    expect(rejected.at(-1)?.item).toBe('Part "The README.md"');
  });

  it("leaves a part alone when no import connects it", () => {
    const draft = { nodes: [node("web"), node("api")], edges: [] };
    expect(checkQuotes(draft).edges).toEqual([]);
  });
});

it("finds the files and folders that the most others import", () => {
  const link = (from: string, to: string) => ({
    from,
    to,
    toType: "file" as const,
    line: 1,
  });
  expect(
    findHubs([
      link("app/a.ts", "lib/db.ts"),
      link("app/b.ts", "lib/db.ts"),
      link("app/c.ts", "lib/auth.ts"),
      // From inside the folder, so it doesn't count for the folder.
      link("lib/auth.ts", "lib/db.ts"),
    ]),
  ).toEqual([
    { path: "lib", users: 3 },
    { path: "lib/db.ts", users: 3 },
  ]);
});

describe("writing Mermaid code", () => {
  it("uses solid arrows for imports and dashed ones for quotes", () => {
    const code = toMermaid(
      check({
        nodes: [node("web"), node("api"), node("lib/db.ts")],
        edges: [edge("api", "lib/db.ts"), edge("web", "api", `fetch("/api/users")`)],
      }),
    );
    expect(code.split("\n")).toEqual([
      "flowchart TD",
      '  n0["The web<br/>web#47;"]',
      '  n1["The api<br/>api#47;"]',
      '  n2["The lib#47;db#46;ts<br/>lib#47;db#46;ts"]',
      expect.stringMatching(/^ {2}classDef c0 fill:#\w+,stroke:#\w+,color:#\w+$/),
      "  class n0,n1,n2 c0",
      '  n1 -->|"uses"| n2',
      '  n0 -.->|"uses"| n1',
      '  n0 --> n2',
    ]);
  });

  it("puts parts in groups, with their kind and shape", () => {
    const { nodes } = check({
      nodes: [
        { ...node("web"), group: "Front end", kind: "page", shape: "entry" },
        { ...node("lib/db.ts"), group: "Data", shape: "database" },
        { ...node("web/admin"), group: "Front end" },
      ],
      edges: [],
    });
    const lines = toMermaid({ nodes, edges: [], rejected: [] }).split("\n");
    expect(lines.filter((l) => !/classDef|style/.test(l))).toEqual([
      "flowchart TD",
      '  subgraph g0["Front end"]',
      '  n0(["The web<br/>page<br/>web#47;"])',
      '  n2["The web#47;admin<br/>web#47;admin#47;"]',
      "  end",
      "  class n0,n2 c0",
      '  subgraph g1["Data"]',
      '  n1[("The lib#47;db#46;ts<br/>lib#47;db#46;ts")]',
      "  end",
      "  class n1 c1",
    ]);
  });

  it("doesn't let a label or group add its own code", () => {
    const code = toMermaid({
      nodes: [
        {
          id: "n0",
          label: 'x"]\nclick n0 "javascript:alert(1)"',
          path: "a`<b>.ts",
          type: "file",
          description: "",
          group: 'x"]\nend\nclick n0 "javascript:alert(1)"',
        },
      ],
      edges: [],
      rejected: [],
    });
    expect(code).not.toMatch(/^\s*click/m);
    expect(code.split("\n")).toHaveLength(7);
    expect(code.split("\n")[2]).toMatch(
      /^ {2}n0\["[\p{L}\p{N} #;]+<br\/>[\p{L}\p{N} #;]+"\]$/u,
    );
  });
});
