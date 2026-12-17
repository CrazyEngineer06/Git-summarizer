import { describe, expect, it } from "vitest";
import { toMermaid } from "../diagram/to-mermaid";
import type { RepoData } from "../github/repo-data";
import { findImports } from "../imports/find-imports";
import { checkFlow } from "./check-flow";
import type { Flow, FlowDraft } from "./flow-data";
import { namesTarget } from "../diagram/names-target";

const SEND = `const reply = await fetch("/api/posts");`;
const SAVE = "const post = await savePost(body);";
const DENY = "if (!user) return deny();";
const INSERT = "return db.insert(post);";
const SHOW = "showMessage(reply);";
const CODE: Record<string, string> = {
  "web/form.tsx": `// ${INSERT}\n${SEND}\n${SHOW}`,
  "api/posts.ts": `import { savePost } from "../lib/posts";\n${DENY}\n${SAVE}`,
  "lib/posts.ts": `export function savePost(post) {\n  ${INSERT}\n}`,
};
const DATA: RepoData = {
  owner: "Acme",
  repo: "Demo",
  commit: "abc",
  entries: [...Object.keys(CODE), "lib/never-read.ts"].map((path) => ({
    path,
    type: "file" as const,
    size: 1,
  })),
  files: Object.entries(CODE).map(([path, content]) => ({
    path,
    content,
    reason: "",
    isCut: false,
  })),
};
const { links } = findImports(DATA.files, DATA.entries);

type Step = FlowDraft["steps"][number];
const to = (step: number, quote = "", label = "") => ({ step, quote, label });
const step = (path: string, quote: string, ...next: Step["next"]): Step => ({
  label: `Step in ${path}`,
  path,
  quote,
  description: "",
  next,
});
const check = (...steps: Step[]) =>
  checkFlow({ title: "Posting", description: "", steps }, DATA, links);

/** Steps as text: "web/form.tsx:2". */
const places = (flow: Flow) =>
  flow.nodes.map(({ path, code }) => `${path}:${code?.line}`);
const arrows = (flow: Flow) =>
  flow.edges.map(({ from, to, proof }) => `${from} ${to} ${proof.kind}`);

describe("checking a flow", () => {
  it("keeps real steps, with the line where each one happens", () => {
    const flow = check(
      step("web/form.tsx", SEND, to(2, SEND)),
      step("api/posts.ts", SAVE, to(3, SAVE)),
      step("lib/posts.ts", INSERT),
    );
    expect(places(flow)).toEqual([
      "web/form.tsx:2",
      "api/posts.ts:3",
      "lib/posts.ts:2",
    ]);
    // The page calls an address, and the API file imports the last one.
    expect(arrows(flow)).toEqual(["n0 n1 quote", "n1 n2 import"]);
    expect(flow.rejected).toEqual([]);
  });

  it.each([
    ["a file we didn't read", "lib/never-read.ts", INSERT],
    ["a made-up file", "lib/redis.ts", INSERT],
    ["a line that isn't there", "lib/posts.ts", "await redis.save(post);"],
    ["a line that is only in a comment", "web/form.tsx", INSERT],
  ])("rejects a step with %s, and its arrow", (_name, path, quote) => {
    const flow = check(
      step("api/posts.ts", DENY, to(2, SAVE), to(3, SAVE)),
      step("api/posts.ts", SAVE),
      step(path, quote),
    );
    expect(places(flow)).toEqual(["api/posts.ts:2", "api/posts.ts:3"]);
    expect(flow.rejected.map((r) => r.item)).toEqual([
      `Step "Step in ${path}"`,
      `Arrow from "Step in api/posts.ts" to "Step in ${path}"`,
    ]);
  });

  it("rejects a real line that has nothing to do with the next step", () => {
    const flow = check(
      step("web/form.tsx", SHOW, to(2, SHOW)),
      step("api/posts.ts", DENY, to(3, DENY)),
      step("api/posts.ts", SAVE),
    );
    expect(places(flow)).toEqual(["api/posts.ts:2", "api/posts.ts:3"]);
  });

  it("picks the right one when a line appears in two functions", () => {
    const load = "const user = await loadUser();";
    const content = [
      "export function remove() {",
      load,
      "await removePost(user);",
      "}",
      "export function post() {",
      load,
      SAVE,
      "}",
    ].join("\n");
    const files = [{ path: "a.ts", content, reason: "", isCut: false }];
    const steps = [step("a.ts", load, to(2, load)), step("a.ts", SAVE)];
    const flow = checkFlow(
      { title: "", description: "", steps },
      { ...DATA, files },
      [],
    );
    expect(places(flow)).toEqual(["a.ts:6", "a.ts:7"]);
    expect(flow.edges[0].proof.line).toBe(6);
  });

  it("lets the flow return to the file it came from, but not elsewhere", () => {
    const back = (path: string, quote: string) =>
      check(
        step("api/posts.ts", SAVE, to(2, SAVE)),
        step("lib/posts.ts", INSERT, to(3, INSERT)),
        step(path, quote),
      );
    expect(arrows(back("api/posts.ts", DENY))).toEqual([
      "n0 n1 import",
      "n1 n2 quote",
    ]);
    expect(arrows(back("web/form.tsx", SHOW))).toEqual(["n0 n1 import"]);
  });

  it("uses the line of the step itself if the other quote is wrong", () => {
    const flow = check(
      step("web/form.tsx", SEND, to(2, "not in the code at all")),
      step("api/posts.ts", SAVE),
    );
    expect(flow.edges[0].proof.text).toBe(SEND);
  });

  it("allows several steps in one file, if a line connects them", () => {
    const steps = (quote: string) =>
      check(
        step("api/posts.ts", DENY, to(2, quote)),
        step("api/posts.ts", SAVE),
      );
    expect(arrows(steps(DENY))).toEqual(["n0 n1 quote"]);
  });

  it("merges two steps that point to the same line", () => {
    const flow = check(
      step("web/form.tsx", SEND, to(2, SEND)),
      step("api/posts.ts", SAVE, to(3, SAVE)),
      step("api/posts.ts", SAVE, to(4, SAVE)),
      step("lib/posts.ts", INSERT),
    );
    expect(arrows(flow)).toEqual(["n0 n1 quote", "n1 n2 import"]);
    expect(flow.rejected).toHaveLength(1);
  });

  it("keeps the longest piece when a flow is cut in two", () => {
    const flow = check(
      step("web/form.tsx", SHOW, to(2, "not in the code at all")),
      step("api/posts.ts", SAVE, to(3)),
      step("lib/posts.ts", INSERT),
    );
    expect(places(flow)).toEqual(["api/posts.ts:3", "lib/posts.ts:2"]);
    expect(flow.rejected.map((r) => r.reason)).toEqual([
      "We found no import, and no line that points to the next step.",
      "We couldn't show how the flow gets there.",
    ]);
  });

  it("copes with loops, and with arrows to steps that don't exist", () => {
    const flow = check(
      step("api/posts.ts", DENY, to(2, DENY), to(9, DENY), to(1, DENY)),
      step("api/posts.ts", SAVE, to(1, SAVE)),
    );
    expect(arrows(flow)).toEqual(["n0 n1 quote", "n1 n0 quote"]);
    expect(flow.rejected[0].item).toContain('"step 9"');
  });

  it("returns an empty flow when there are no steps", () => {
    expect(check()).toMatchObject({ nodes: [], edges: [], rejected: [] });
  });
});

describe("does a line point to another file?", () => {
  it.each([
    // An address, a variable, a package and a name defined in the file.
    ["fetch(`/api/posts/${id}`)", "web/edit.tsx", "app/api/posts/[id]/route.ts"],
    ["LoginService.accessToken({", "web/auth.ts", "server/routes/login.py"],
    ["userRepository.save(user)", "com/acme/Api.java", "com/acme/UserRepository.java"],
    ["b := binding.Default(method)", "context.go", "binding/binding.go"],
    ["c.Next()", "logger.go", "context.go", "func (c *Context) Next() {"],
    ["await Handle(request)", "Api.cs", "Todo.cs", "  public async Task<int> Handle(Request r)"],
    ['fetch("/api/notes", {', "web/app.js", "src/server.js", 'app.post("/api/notes", save);'],
    ["fetch(`/api/notes/${id}`)", "web/app.js", "src/server.js", "app.get('/api/notes/:id')"],
    ["await db.post.create({", "api/save.ts", "prisma/schema.prisma", "model Post {"],
    ["<Editor post={x} />", "web/edit.tsx", "ui/rich.tsx", "export function Editor("],
  ])("yes: %s", (line, from, path, content = "") => {
    expect(namesTarget(line, from, path, [{ path, content, reason: "", isCut: false }])).toBe(true);
  });

  it.each([
    ["<PostItem key={post.id} post={post} />", "app/page.tsx", "components/editor.tsx"],
    // Every address contains "api", and both files are in "acme".
    ["fetch(`/api/posts`)", "web/edit.tsx", "app/api/users/route.ts"],
    ["acme.start(config)", "com/acme/Api.java", "com/acme/User.java"],
    // A different address.
    ['fetch("/api/note")', "web/app.js", "src/server.js", 'app.post("/api/notes", save);'],
    // These lines start a function, so they don't call anything.
    ["public void save(Article article) {", "Repository.java", "ArticleQueries.java"],
    ["export async function editPost(id) {", "web/edit.tsx", "lib/posts.ts"],
    // Called in the other file, but not defined there.
    ["c.Next()", "logger.go", "context.go", "c.Next()"],
  ])("no: %s", (line, from, path, content = "") => {
    expect(namesTarget(line, from, path, [{ path, content, reason: "", isCut: false }])).toBe(false);
  });
});

it("draws steps from top to bottom, with numbers and line numbers", () => {
  const flow = check(
    step("api/posts.ts", SAVE, to(2, SAVE, "valid post")),
    step("lib/posts.ts", INSERT),
  );
  const code = toMermaid(flow, { kind: "steps" }).replace(/#(\d+);/g, (_m, n) =>
    String.fromCodePoint(Number(n)),
  );
  expect(code.split("\n")).toEqual([
    "flowchart TD",
    '  n0["1. Step in api/posts.ts<br/>api/posts.ts, line 3"]',
    '  n1["2. Step in lib/posts.ts<br/>lib/posts.ts, line 2"]',
    '  n0 -->|"valid post"| n1',
  ]);
});
