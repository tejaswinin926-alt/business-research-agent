import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  DEFAULT_FALLBACK_GEMINI_MODEL,
  DEFAULT_PRIMARY_GEMINI_MODEL,
  GeminiServiceError,
  generateStructuredJson,
  isGeminiQuotaExhaustedError,
  isTransientGeminiError,
  runWithGeminiPipelineContext,
  type GeminiClientLike,
  type GeminiResilienceLogger,
} from "@/lib/gemini";

const sampleSchema = z.object({
  status: z.string(),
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

describe("Gemini Resilience: Retry & Fallback", () => {
  it("uses primary model (gemini-3.8-flash) and succeeds on first attempt without fallback", async () => {
    const modelsCalled: string[] = [];
    const { logger, infos, warns } = createSpyLogger();

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          return { text: '{"status":"ok"}' };
        },
      },
    };

    const result = await generateStructuredJson({
      prompt: "Ping",
      systemInstruction: "Return JSON",
      schema: sampleSchema,
      client,
      logger,
      sleepFn: async () => {},
    });

    expect(result).toEqual({ status: "ok" });
    expect(modelsCalled).toEqual([DEFAULT_PRIMARY_GEMINI_MODEL]);
    expect(infos[0]).toContain(DEFAULT_PRIMARY_GEMINI_MODEL);
    expect(warns).toHaveLength(0);
  });

  it("retries transient 503 errors with exponential backoff and succeeds on primary", async () => {
    const modelsCalled: string[] = [];
    const sleepDelays: number[] = [];
    const { logger, warns } = createSpyLogger();
    let attempts = 0;

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          attempts += 1;
          if (attempts < 3) {
            throw new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
          }
          return { text: '{"status":"recovered"}' };
        },
      },
    };

    const result = await generateStructuredJson({
      prompt: "Ping",
      systemInstruction: "Return JSON",
      schema: sampleSchema,
      client,
      logger,
      baseDelayMs: 500,
      sleepFn: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    expect(result).toEqual({ status: "recovered" });
    expect(modelsCalled).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
    ]);
    expect(sleepDelays).toEqual([500, 1000]);
    expect(warns).toHaveLength(2);
  });

  it("falls back to gemini-3.5-flash-lite after primary exhausts 503/429 retries", async () => {
    const modelsCalled: string[] = [];
    const { logger, warns } = createSpyLogger();

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          if (model === DEFAULT_PRIMARY_GEMINI_MODEL) {
            throw new Error("429 RESOURCE_EXHAUSTED");
          }
          return { text: '{"status":"fallback-ok"}' };
        },
      },
    };

    const result = await generateStructuredJson({
      prompt: "Ping",
      systemInstruction: "Return JSON",
      schema: sampleSchema,
      client,
      logger,
      maxRetriesPerModel: 2,
      baseDelayMs: 100,
      sleepFn: async () => {},
    });

    expect(result).toEqual({ status: "fallback-ok" });
    expect(modelsCalled).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
    ]);
    expect(
      warns.some((w) => w.includes(`falling back to "${DEFAULT_FALLBACK_GEMINI_MODEL}"`))
    ).toBe(true);
  });

  it("throws GeminiServiceError without fabricating when both primary and fallback fail", async () => {
    const modelsCalled: string[] = [];
    const { logger } = createSpyLogger();

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          throw new Error("503 UNAVAILABLE");
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Ping",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        maxRetriesPerModel: 1,
        baseDelayMs: 10,
        sleepFn: async () => {},
      })
    ).rejects.toThrow(GeminiServiceError);

    expect(modelsCalled).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
    ]);
  });

  it("does NOT retry or fall back on authentication (401/403) or invalid request (400) errors", async () => {
    const modelsCalled: string[] = [];
    const { logger } = createSpyLogger();

    const authError = Object.assign(new Error("API_KEY_INVALID"), {
      status: 401,
    });
    expect(isTransientGeminiError(authError)).toBe(false);

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          throw authError;
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Ping",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        sleepFn: async () => {},
      })
    ).rejects.toThrow(GeminiServiceError);

    expect(modelsCalled).toEqual([DEFAULT_PRIMARY_GEMINI_MODEL]);
  });

  it("does NOT retry or fall back on JSON parse or Zod schema errors", async () => {
    const modelsCalled: string[] = [];
    const { logger } = createSpyLogger();

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          return { text: '{"wrongKey":123}' };
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Ping",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        sleepFn: async () => {},
      })
    ).rejects.toThrow(GeminiServiceError);

    expect(modelsCalled).toEqual([DEFAULT_PRIMARY_GEMINI_MODEL]);
  });

  it("short-circuits primary retries in later stages of the same pipeline after a 429 quota exhaustion", async () => {
    const modelsCalled: string[] = [];
    const { logger, warns } = createSpyLogger();

    const quotaErr = Object.assign(new Error("429 RESOURCE_EXHAUSTED"), {
      status: 429,
    });
    expect(isGeminiQuotaExhaustedError(quotaErr)).toBe(true);
    expect(isGeminiQuotaExhaustedError(new Error("503 UNAVAILABLE"))).toBe(
      false
    );

    const client: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          modelsCalled.push(model);
          if (model === DEFAULT_PRIMARY_GEMINI_MODEL) {
            throw quotaErr;
          }
          return { text: '{"status":"fallback-ok"}' };
        },
      },
    };

    await runWithGeminiPipelineContext(async () => {
      // Stage 1: planning hits 429 and falls back after retries
      await generateStructuredJson({
        prompt: "Stage 1",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        maxRetriesPerModel: 2,
        baseDelayMs: 10,
        sleepFn: async () => {},
      });

      // Stage 2 & 3: analyzing and verifying should route directly to fallback
      await generateStructuredJson({
        prompt: "Stage 2",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        maxRetriesPerModel: 2,
        baseDelayMs: 10,
        sleepFn: async () => {},
      });

      await generateStructuredJson({
        prompt: "Stage 3",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client,
        logger,
        maxRetriesPerModel: 2,
        baseDelayMs: 10,
        sleepFn: async () => {},
      });
    });

    expect(modelsCalled).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
    ]);
    expect(
      warns.some((w) => w.includes("already hit 429 quota exhaustion"))
    ).toBe(true);
  });

  it("does NOT short-circuit primary model on 503 errors and isolates quota state across concurrent pipelines", async () => {
    const pipeline1Models: string[] = [];
    const pipeline2Models: string[] = [];
    const { logger } = createSpyLogger();

    const client1: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          pipeline1Models.push(model);
          if (model === DEFAULT_PRIMARY_GEMINI_MODEL) {
            throw new Error("429 RESOURCE_EXHAUSTED");
          }
          return { text: '{"status":"p1-fallback"}' };
        },
      },
    };

    const client2: GeminiClientLike = {
      models: {
        generateContent: async ({ model }) => {
          pipeline2Models.push(model);
          if (pipeline2Models.length === 1) {
            throw new Error("503 UNAVAILABLE");
          }
          return { text: '{"status":"p2-primary"}' };
        },
      },
    };

    await Promise.all([
      runWithGeminiPipelineContext(async () => {
        await generateStructuredJson({
          prompt: "P1-S1",
          systemInstruction: "Return JSON",
          schema: sampleSchema,
          client: client1,
          logger,
          maxRetriesPerModel: 0,
          sleepFn: async () => {},
        });
        await generateStructuredJson({
          prompt: "P1-S2",
          systemInstruction: "Return JSON",
          schema: sampleSchema,
          client: client1,
          logger,
          maxRetriesPerModel: 0,
          sleepFn: async () => {},
        });
      }),
      runWithGeminiPipelineContext(async () => {
        // Stage 1 recovers from 503 on retry; Stage 2 still uses primary
        await generateStructuredJson({
          prompt: "P2-S1",
          systemInstruction: "Return JSON",
          schema: sampleSchema,
          client: client2,
          logger,
          maxRetriesPerModel: 1,
          baseDelayMs: 1,
          sleepFn: async () => {},
        });
        await generateStructuredJson({
          prompt: "P2-S2",
          systemInstruction: "Return JSON",
          schema: sampleSchema,
          client: client2,
          logger,
          maxRetriesPerModel: 1,
          baseDelayMs: 1,
          sleepFn: async () => {},
        });
      }),
    ]);

    expect(pipeline1Models).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
      DEFAULT_FALLBACK_GEMINI_MODEL,
    ]);
    expect(pipeline2Models).toEqual([
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
      DEFAULT_PRIMARY_GEMINI_MODEL,
    ]);
  });
});
