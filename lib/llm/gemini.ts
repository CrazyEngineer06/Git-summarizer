import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { AppError } from "../app-error";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 120_000;
const MAX_OUTPUT_TOKENS = 16_000;
// Waits between tries when Gemini is too busy to answer. That is common on
// the free tier and usually passes quickly.
const BUSY_PAUSES_MS = [5_000, 15_000, 30_000];

export function getModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

type Question<T> = {
  /** Our own rules. Text from a repository must never go in here. */
  instructions: string;
  /** The material to analyze, which we don't trust. */
  input: string;
  /** The shape the answer must have. */
  schema: z.ZodType<T>;
};

/** Asks Gemini a question and returns an answer that fits the schema. */
export async function askGemini<T>(question: Question<T>): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      "missing_key",
      "Add a GEMINI_API_KEY to .env.local to get the summary and diagrams, then restart the app.",
    );
  }

  const model = getModel();
  const startedAt = Date.now();
  const gemini = new GoogleGenAI({ apiKey });

  const interaction = await retryWhileBusy(() =>
    gemini.interactions.create(
      {
        model,
        system_instruction: question.instructions,
        input: question.input,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: toGeminiSchema(question.schema),
        },
        generation_config: { max_output_tokens: MAX_OUTPUT_TOKENS },
        // Don't keep a copy of this conversation on Google's servers for
        // later use. We never continue it.
        store: false,
        // There is deliberately no "tools" setting, so even if text in a
        // repository tricks the model, it can only write an answer.
      },
      // Google's library would also repeat requests that failed for other
      // reasons, and quietly use up the quota.
      { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } },
    ),
  ).catch((error: unknown) => {
    throw toAppError(error, model);
  });

  const { status, usage } = interaction;
  console.log(
    `[gemini] ${model} -> ${status} in ${Date.now() - startedAt} ms ` +
      `(${usage?.total_input_tokens ?? "?"} tokens in, ${usage?.total_output_tokens ?? "?"} out)`,
  );

  // The schema is a strong hint to Gemini, not a guarantee. Check the answer.
  const answer = question.schema.safeParse(parseJson(interaction.output_text));
  if (status !== "completed" || !answer.success) {
    console.error(
      `[gemini] unusable answer (${status}):`,
      answer.error?.message ?? "",
    );
    throw new AppError(
      "llm_failed",
      "Gemini's answer was incomplete or had the wrong format. Trying again often helps.",
    );
  }
  return answer.data;
}

async function retryWhileBusy<T>(ask: () => Promise<T>): Promise<T> {
  for (const pause of BUSY_PAUSES_MS) {
    try {
      return await ask();
    } catch (error) {
      if ((error as { status?: number }).status !== 503) throw error;
      console.log(`[gemini] busy, trying again in ${pause / 1000} s`);
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return ask();
}

function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _unused, ...rest } = z.toJSONSchema(schema);
  return rest;
}

function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return null;
  }
}

function toAppError(error: unknown, model: string): AppError {
  const { status, body } = error as { status?: number; body?: unknown };
  const details = typeof body === "string" ? body : "";
  console.error(`[gemini] ${model} failed (${status ?? "no answer"}):`, details);

  if (status === undefined) {
    return new AppError(
      "llm_failed",
      "Couldn't reach Gemini, or it took too long to answer. Try again.",
    );
  }
  // A wrong key gives status 400, like many other problems, so check why.
  if (status === 401 || status === 403 || details.includes("API_KEY_INVALID")) {
    return new AppError(
      "bad_key",
      "Gemini rejected the key. Check GEMINI_API_KEY in .env.local, then restart the app.",
    );
  }
  if (status === 404) {
    return new AppError(
      "llm_failed",
      `Gemini doesn't offer the model "${model}" to your account. Check GEMINI_MODEL in .env.local.`,
    );
  }
  if (status === 429) {
    return new AppError(
      "rate_limited",
      "Gemini's request limit has been reached. The free tier has limits per minute and per day.",
      readRetryTime(details),
    );
  }
  if (status === 503) {
    return new AppError(
      "llm_failed",
      "Gemini is still too busy after several tries. Wait a few minutes, then try again.",
    );
  }
  return new AppError(
    "llm_failed",
    `Gemini had a problem (status ${status}). Try again in a minute.`,
  );
}

// Gemini puts the wait in its error details, as in "retryDelay": "31s".
function readRetryTime(details: string): Date | undefined {
  const seconds = Number(/"retryDelay":\s*"([\d.]+)s"/.exec(details)?.[1]);
  return seconds > 0 ? new Date(Date.now() + seconds * 1000) : undefined;
}
