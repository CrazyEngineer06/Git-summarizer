import { z } from "zod";
import { diagramSchema } from "../diagram/diagram-data";

/** What Gemini sends: a draft that we check before drawing anything. */
export const flowDraftSchema = z.object({
  title: z
    .string()
    .describe('The flow in 2 to 8 words, such as "A visitor creates a post".'),
  description: z
    .string()
    .describe("What starts this flow and how it ends. One or two sentences."),
  steps: z
    .array(
      z.object({
        label: z
          .string()
          .describe('What happens, in 2 to 6 words, such as "Checks the login".'),
        path: z.string().describe("Exact path of the file where it happens."),
        quote: z
          .string()
          .describe(
            "The line of code in that file that does this. One line, copied exactly.",
          ),
        description: z
          .string()
          .describe("What happens here and why. One sentence."),
        next: z
          .array(
            z.object({
              step: z
                .number()
                .int()
                .describe("Number of the step that follows. The first is 1."),
              label: z
                .string()
                .describe(
                  'When or how the flow goes there, in 1 to 4 words, such as "if logged in". Can be empty.',
                ),
              quote: z
                .string()
                .describe(
                  "The line in this step's own file that leads to the next step, such as a function call. One line, copied exactly.",
                ),
            }),
          )
          .describe("Where the flow goes from here. Empty for a last step."),
      }),
    )
    .describe("The steps in order. 4 to 9 of them, or none if there's no flow."),
});
export type FlowDraft = z.infer<typeof flowDraftSchema>;

/** A flow is a diagram whose parts are steps, so we can draw it the same way. */
export const flowSchema = diagramSchema.extend({
  title: z.string(),
  description: z.string(),
});
export type Flow = z.infer<typeof flowSchema>;
