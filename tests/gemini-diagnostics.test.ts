import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  DEFAULT_PRIMARY_GEMINI_MODEL,
  GeminiServiceError,
  generateStructuredJson,
  type GeminiClientLike,
  type GeminiResilienceLogger,
} from "@/lib/gemini";

const sampleSchema = z.object({
  status: z.string(),
  count: z.number(),
});

function createSpyLogger(): {
  logger: GeminiResilienceLogger;
  infos: string[];
  warns: string[];
} {
  const infos: string[] = [];
  const warns: string[] = [];
  return {
    infos,
    warns,
    logger: {
      info: (msg) => infos.push(msg),
      warn: (msg) => warns.push(msg),
    },
  };
}

describe("Gemini Structured Output: Safe Parse-Failure Diagnostics", () => {
  it("logs modelUsed, finishReason, rawLength, stage, and sanitized syntaxError without leaking raw response or secrets", async () => {
    const { logger, warns } = createSpyLogger();
    const secretMarker = "AIzaSyFakeSecretNeverLogMe12345";
    const sensitiveRawPayload = `{"status": "broken_${secretMarker}_RAW_RESPONSE_TEXT"`;

    const client: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: sensitiveRawPayload,
          candidates: [{ finishReason: "MAX_TOKENS" }],
        }),
      },
    };

    let caughtError: unknown;
    try {
      await generateStructuredJson({
        prompt: `Analyze with key=${secretMarker}`,
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        stageContext: "analyzing",
        client,
        logger,
        sleepFn: async () => {},
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(GeminiServiceError);
    const serviceError = caughtError as GeminiServiceError;
    expect(serviceError.message).toBe(
      "Gemini returned invalid JSON that could not be parsed."
    );
    expect(serviceError.modelUsed).toBe(DEFAULT_PRIMARY_GEMINI_MODEL);
    expect(serviceError.message).not.toContain(secretMarker);
    expect(serviceError.message).not.toContain("RAW_RESPONSE_TEXT");

    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain(`model="${DEFAULT_PRIMARY_GEMINI_MODEL}"`);
    expect(warns[0]).toContain('finishReason="MAX_TOKENS"');
    expect(warns[0]).toContain(`rawLength=${sensitiveRawPayload.length}`);
    expect(warns[0]).toContain('stage="analyzing"');
    expect(warns[0]).toContain("syntaxError=");
    // Must never leak raw payload or secret
    expect(warns[0]).not.toContain(secretMarker);
    expect(warns[0]).not.toContain("RAW_RESPONSE_TEXT");
  });

  it("keeps JSON parse errors distinct from Zod schema-validation errors without retrying either", async () => {
    let parseCalls = 0;
    const parseClient: GeminiClientLike = {
      models: {
        generateContent: async () => {
          parseCalls += 1;
          return {
            text: "{not valid json",
            candidates: [{ finishReason: "STOP" }],
          };
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Test",
        systemInstruction: "Test",
        schema: sampleSchema,
        client: parseClient,
        logger: createSpyLogger().logger,
        sleepFn: async () => {},
      })
    ).rejects.toThrow("Gemini returned invalid JSON that could not be parsed.");
    expect(parseCalls).toBe(1);

    let schemaCalls = 0;
    const schemaClient: GeminiClientLike = {
      models: {
        generateContent: async () => {
          schemaCalls += 1;
          return {
            text: '{"status":"ok","count":"not-a-number"}',
            candidates: [{ finishReason: "STOP" }],
          };
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Test",
        systemInstruction: "Test",
        schema: sampleSchema,
        client: schemaClient,
        logger: createSpyLogger().logger,
        sleepFn: async () => {},
      })
    ).rejects.toThrow(/Gemini JSON did not match expected schema:/);
    expect(schemaCalls).toBe(1);
  });
});
