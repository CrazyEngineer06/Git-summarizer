import "server-only";
import { AppError } from "../app-error";
import type { Cache } from "../cache/types";
import type { RepoData } from "../github/repo-data";
import { findImports } from "../imports/find-imports";
import { findUses } from "../imports/find-uses";
import { askGemini } from "../llm/gemini";
import { loadAnswer } from "../llm/load-answer";
import { buildRepoInput, SAFETY_RULES } from "../llm/repo-prompt";
import { checkDiagram } from "./check-diagram";
import { findHubs } from "./find-hubs";
import { diagramSchema, draftSchema, type Diagram } from "./diagram-data";

// Raise this when the instructions, schemas, checks or import rules change,
// so that diagrams made by older code are ignored.
const DIAGRAM_VERSION = 5;

const INSTRUCTIONS = `You draw architecture diagrams for developers who are new to a code repository.
Show the real parts of the system, sorted into groups, and how they work together. A newcomer should see what the project consists of and where to start reading.

Choosing parts:
- Use 10 to 18 parts for a normal project, and fewer for a small one. Cover the whole project: every separate program, and for each one its entry point, its main building blocks and its data.
- Be specific. "Auth hook" in hooks/useAuth.ts says more than "Frontend" in frontend/src.
- Point a part to the one file that best represents it. Use a folder only if many similar files do one job together, such as all API routes or all shared components.
- Choose files whose content is in the input, because connections can only be proven there.
- The most used list was made by a program. It shows the files and folders that tie this project together, so include those that matter. Parts that share no used file end up unconnected and are thrown away.
- Don't list every page or route. Show the 2 to 4 most important ones, or their folder.
- Show a database as the file that the other code goes through to reach it, such as lib/db.ts or core/db.py. Only use a schema or migrations if there is no such file, or as an extra part. Use the shape "database" for it.
- If one program talks to another, include both ends: the file that sends the requests, and the file that handles them.
- The shape "entry" is only for the one file where a program starts. Pages and routes are "code".
- Only use paths from the folder list, the file names or the import list. Copy them exactly.
- Leave out tests, examples, documentation and general helpers such as lib/utils.ts, unless they are the point of the project.

Grouping:
- Use 3 to 5 groups with 2 to 6 parts each, or fewer for a small project. Name each group after its role in this project, such as "React dashboard", "API server" or "Data and storage".

Choosing connections:
- An edge goes from the part that uses something to the part that is used. Both ends must be parts that you listed.
- Connect every part to at least one other part, and connect the groups to each other.
- Label each edge with a verb that says what happens, such as "checks login with", "reads and writes" or "sends requests to". Don't write "imports" or "uses".
- The import list was made by a program and is reliable. Prefer connections that it shows.
- For a page that calls a server address, or code that talks to a database, quote the line that does it.
- Every connection is checked against the code, and those without proof are thrown away. Don't guess.

Write labels in plain English, as plain text.

${SAFETY_RULES}`;

export async function loadDiagram(
  data: RepoData,
  cache: Cache,
): Promise<{ diagram: Diagram; fromCache: boolean }> {
  const { value, fromCache } = await loadAnswer({
    name: "diagram",
    version: DIAGRAM_VERSION,
    data,
    cache,
    schema: diagramSchema,
    create: async () => {
      const imports = findImports(data.files, data.entries).links;
      const links = [...imports, ...findUses(data.files, imports)];
      const draft = await askGemini({
        instructions: INSTRUCTIONS,
        input: buildRepoInput(data, links, [
          {
            name: "MOST USED LIST",
            lines: findHubs(links).map(
              ({ path, users }) =>
                `${JSON.stringify(path || ".")} is imported by ${users} files`,
            ),
          },
        ]),
        schema: draftSchema,
      });
      const diagram = checkDiagram(draft, data, links);
      console.log(
        `[diagram] kept ${diagram.nodes.length} parts and ${diagram.edges.length} connections, rejected ${diagram.rejected.length}`,
      );
      if (diagram.nodes.length === 0) {
        throw new AppError(
          "llm_failed",
          "None of the parts Gemini suggested exist in this repo. Trying again often helps.",
        );
      }
      return diagram;
    },
  });
  return { diagram: value, fromCache };
}
