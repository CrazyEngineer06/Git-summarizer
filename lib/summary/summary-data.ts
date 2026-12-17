import { z } from "zod";

// Gemini receives this schema, including the descriptions, so they work as
// instructions for each field.
export const summarySchema = z.object({
  purpose: z
    .string()
    .describe(
      "What the project does, who it is for and how it works overall. One or two short paragraphs separated by a blank line.",
    ),
  techStack: z
    .array(
      z.object({
        name: z.string().describe("Language, framework, library or service."),
        usedFor: z.string().describe("Its job in this project. One short phrase."),
        source: z
          .string()
          .describe("Path of one provided file that shows this is used."),
      }),
    )
    .describe("The most important technologies first. At most 10."),
  folders: z
    .array(
      z.object({
        path: z.string().describe("Exact path from the folder list."),
        description: z.string().describe("What it contains. One sentence."),
      }),
    )
    .describe("The folders a newcomer should know. At most 12."),
  howToRun: z
    .array(
      z.object({
        description: z.string().describe("What this step does. One sentence."),
        command: z
          .string()
          .describe("The command to type, or an empty string if there is none."),
        source: z
          .string()
          .describe("Path of the provided file this step comes from."),
      }),
    )
    .describe(
      "Steps to install and run the project on your own computer, in order. At most 8. Empty if the files don't explain it.",
    ),
});
export type Summary = z.infer<typeof summarySchema>;
