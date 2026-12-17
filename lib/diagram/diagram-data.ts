import { z } from "zod";

/** What Gemini sends: a draft that we check before drawing anything. */
export const draftSchema = z.object({
  nodes: z
    .array(
      z.object({
        label: z
          .string()
          .describe("What this part is, in 1 to 4 plain words. Not its path."),
        path: z
          .string()
          .describe(
            'Exact path of the file or folder that is this part. Use "." for the top folder.',
          ),
        kind: z
          .string()
          .describe(
            'What sort of thing it is, in 1 to 3 words, such as "React hook", "route handlers" or "data access".',
          ),
        shape: z
          .enum(["code", "entry", "database"])
          .describe(
            '"entry" if the program or page starts here, "database" if it defines or opens stored data, otherwise "code".',
          ),
        group: z
          .string()
          .describe(
            'The area it belongs to, in 1 to 4 words, such as "React dashboard". Use the same words for every part of that area.',
          ),
        description: z.string().describe("What this part does. One sentence."),
      }),
    )
    .describe("The main parts, with parts of the same group together."),
  edges: z
    .array(
      z.object({
        from: z.string().describe("Path of the part that uses the other one."),
        to: z.string().describe("Path of the part that is used."),
        label: z
          .string()
          .describe("What it does with the other part, in 1 to 4 words."),
        quote: z
          .string()
          .describe(
            "One line of code, copied exactly from a file of the 'from' part, that uses the other part. Empty only if the import list shows this connection.",
          ),
      }),
    )
    .describe("How the parts connect. At most 30."),
});
export type DiagramDraft = z.infer<typeof draftSchema>;

/** The line of code that supports an arrow. */
const proofSchema = z.object({
  /**
   * "import" and "use" were found by our own code and give a solid arrow.
   * "quote" was pointed out by Gemini and gives a dashed one.
   */
  kind: z.enum(["import", "use", "quote"]),
  file: z.string(),
  line: z.number(),
  text: z.string(),
  /** The file in between, if the first file imports the other through it. */
  via: z.string().optional(),
});

const nodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** "" means the top folder of the repo. */
  path: z.string(),
  type: z.enum(["file", "folder"]),
  description: z.string(),
  /** Only in architecture diagrams: these decide how the box looks. */
  kind: z.string().optional(),
  shape: z.enum(["code", "entry", "database"]).optional(),
  group: z.string().optional(),
  /** Only in flowcharts: the line of code where this step happens. */
  code: z.object({ line: z.number(), text: z.string() }).optional(),
});

const edgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string(),
  proof: proofSchema,
});

export const diagramSchema = z.object({
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  /** What Gemini suggested but the code doesn't support. */
  rejected: z.array(z.object({ item: z.string(), reason: z.string() })),
});
export type Diagram = z.infer<typeof diagramSchema>;
export type DiagramNode = z.infer<typeof nodeSchema>;
export type DiagramEdge = z.infer<typeof edgeSchema>;
export type Proof = z.infer<typeof proofSchema>;
