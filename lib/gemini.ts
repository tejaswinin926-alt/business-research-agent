import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { EnvValidationError, getServerEnv } from "./validation";

export const DEFAULT_PRIMARY_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

interface GeminiPipelineQuotaState {
  quotaExhaustedModels: Set<string>;
}

const geminiPipelineStorage =
  new AsyncLocalStorage<GeminiPipelineQuotaState>();

/**
 * Scopes per-pipeline Gemini quota-exhaustion state to a single orchestration execution
 * so concurrent requests never share mutable fallback state.
 */
export function runWithGeminiPipelineContext<T>(
  fn: () => Promise<T>
): Promise<T> {
  return geminiPipelineStorage.run(
    { quotaExhaustedModels: new Set<string>() },
    fn
  );
}

export interface GeminiClientLike {
  models: {
    generateContent: (params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
        temperature?: number;
        responseMimeType?: string;
        responseJsonSchema?: unknown;
      };
    }) => Promise<{
      text?: string;
      candidates?: Array<{ finishReason?: string }>;
    }>;
  };
}

export interface GeminiResilienceLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
}

const defaultLogger: GeminiResilienceLogger = {
  info: (message) => console.info(message),
  warn: (message) => console.warn(message),
};

export class GeminiServiceError extends Error {
  constructor(
    message: string,
    public readonly causeError?: unknown,
    public readonly modelUsed?: string
  ) {
    super(message);
    this.name = "GeminiServiceError";
  }
}

export function createGeminiClient(apiKey?: string): GoogleGenAI {
  if (typeof window !== "undefined") {
    throw new Error("Gemini client must only be initialized on the server.");
  }

  const resolvedKey = apiKey ?? getServerEnv().GEMINI_API_KEY;
  return new GoogleGenAI({ apiKey: resolvedKey });
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  if (timeoutMs <= 0) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new GeminiServiceError(message));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function getNumericStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const record = error as Record<string, unknown>;
  if (typeof record.status === "number") {
    return record.status;
  }
  if (typeof record.code === "number") {
    return record.code;
  }
  return undefined;
}

/**
 * Classifies whether a Gemini error is transient (503, 429, 5xx, timeout, or temporary network failure).
 * Authentication errors (401/403), invalid requests (400/404), and schema/parse errors are NOT transient.
 */
export function isTransientGeminiError(error: unknown): boolean {
  if (error instanceof EnvValidationError) {
    return false;
  }

  const status = getNumericStatus(error);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  if (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = message.toLowerCase();

  // Explicit non-retryable auth / invalid-argument indicators
  if (
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated") ||
    lower.includes("invalid_argument") ||
    lower.includes('"code":400') ||
    lower.includes('"code":401') ||
    lower.includes('"code":403') ||
    lower.includes('"code":404')
  ) {
    return false;
  }

  return (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("eai_again") ||
    lower.includes("enotfound") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  );
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ResilienceConfig {
  primaryModel: string;
  fallbackModel: string | null;
  maxRetriesPerModel: number;
  baseDelayMs: number;
  maxDelayMs: number;
  sleepFn: (ms: number) => Promise<void>;
  logger: GeminiResilienceLogger;
}

function resolveModels(options: {
  model?: string;
  fallbackModel?: string | null;
}): { primaryModel: string; fallbackModel: string | null } {
  const primaryModel =
    options.model?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    DEFAULT_PRIMARY_GEMINI_MODEL;

  let fallbackModel: string | null;
  if (options.fallbackModel === null) {
    fallbackModel = null;
  } else if (options.fallbackModel !== undefined) {
    fallbackModel = options.fallbackModel.trim() || null;
  } else {
    const envFallback = process.env.GEMINI_FALLBACK_MODEL?.trim();
    if (envFallback?.toLowerCase() === "none") {
      fallbackModel = null;
    } else {
      fallbackModel = envFallback || DEFAULT_FALLBACK_GEMINI_MODEL;
    }
  }

  if (fallbackModel === primaryModel) {
    fallbackModel = null;
  }

  return { primaryModel, fallbackModel };
}

async function runModelWithBackoff<T>(
  model: string,
  operation: (modelName: string) => Promise<T>,
  config: Pick<
    ResilienceConfig,
    "maxRetriesPerModel" | "baseDelayMs" | "maxDelayMs" | "sleepFn" | "logger"
  >
): Promise<T> {
  const maxAttempts = Math.max(1, config.maxRetriesPerModel + 1);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(model);
    } catch (error) {
      lastError = error;
      if (!isTransientGeminiError(error) || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = Math.min(
        config.maxDelayMs,
        config.baseDelayMs * Math.pow(2, attempt - 1)
      );
      config.logger.warn(
        `[gemini] Transient error on model "${model}" (attempt ${attempt}/${maxAttempts}); retrying in ${delayMs}ms.`
      );
      if (delayMs > 0) {
        await config.sleepFn(delayMs);
      }
    }
  }

  throw lastError;
}

/**
 * Classifies whether a Gemini error represents a confirmed HTTP 429 / RESOURCE_EXHAUSTED quota failure.
 * Used to short-circuit repeated primary-model retries in subsequent stages of the same pipeline.
 */
export function isGeminiQuotaExhaustedError(error: unknown): boolean {
  if (error instanceof EnvValidationError) {
    return false;
  }

  const status = getNumericStatus(error);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  if (status === 429) {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = message.toLowerCase();

  if (
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated") ||
    lower.includes("invalid_argument") ||
    lower.includes('"code":400') ||
    lower.includes('"code":401') ||
    lower.includes('"code":403') ||
    lower.includes('"code":404')
  ) {
    return false;
  }

  return (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota")
  );
}

async function executeWithResilience<T>(
  operation: (modelName: string) => Promise<T>,
  config: ResilienceConfig
): Promise<{ result: T; modelUsed: string }> {
  const pipelineState = geminiPipelineStorage.getStore();

  if (
    pipelineState?.quotaExhaustedModels.has(config.primaryModel) &&
    config.fallbackModel
  ) {
    config.logger.warn(
      `[gemini] Primary model "${config.primaryModel}" already hit 429 quota exhaustion in this pipeline; routing directly to "${config.fallbackModel}".`
    );

    const fallbackResult = await runModelWithBackoff(
      config.fallbackModel,
      operation,
      {
        ...config,
        maxRetriesPerModel: Math.min(1, config.maxRetriesPerModel),
      }
    );
    return { result: fallbackResult, modelUsed: config.fallbackModel };
  }

  config.logger.info(`[gemini] Requesting primary model "${config.primaryModel}".`);

  try {
    const result = await runModelWithBackoff(
      config.primaryModel,
      operation,
      config
    );
    return { result, modelUsed: config.primaryModel };
  } catch (primaryError) {
    if (isGeminiQuotaExhaustedError(primaryError)) {
      pipelineState?.quotaExhaustedModels.add(config.primaryModel);
    }

    if (!isTransientGeminiError(primaryError) || !config.fallbackModel) {
      throw primaryError;
    }

    config.logger.warn(
      `[gemini] Primary model "${config.primaryModel}" failed with transient error; falling back to "${config.fallbackModel}".`
    );

    const fallbackResult = await runModelWithBackoff(
      config.fallbackModel,
      operation,
      {
        ...config,
        maxRetriesPerModel: Math.min(1, config.maxRetriesPerModel),
      }
    );
    return { result: fallbackResult, modelUsed: config.fallbackModel };
  }
}

const COMPLEX_JSON_SCHEMA_KEYS = new Set([
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);

function stripComplexityConstraints(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripComplexityConstraints);
  }
  if (node && typeof node === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (COMPLEX_JSON_SCHEMA_KEYS.has(key)) {
        continue;
      }
      cleaned[key] = stripComplexityConstraints(value);
    }
    return cleaned;
  }
  return node;
}

/**
 * Derives a simplified JSON Schema from an existing Zod schema by removing only
 * length/cardinality bounds (minLength, maxLength, minItems, maxItems) that can
 * trigger Gemini serving-state complexity errors, while preserving all properties,
 * required fields, nested objects/arrays, types, and enums.
 */
export function deriveSimplifiedGenerationJsonSchema(
  schema: z.ZodTypeAny
): Record<string, unknown> {
  const fullJsonSchema = z.toJSONSchema(schema);
  return stripComplexityConstraints(fullJsonSchema) as Record<string, unknown>;
}

export interface GenerateStructuredOptions<TSchema extends z.ZodTypeAny> {
  prompt: string;
  systemInstruction: string;
  schema: TSchema;
  responseJsonSchema?: unknown;
  model?: string;
  fallbackModel?: string | null;
  temperature?: number;
  timeoutMs?: number;
  maxRetriesPerModel?: number;
  baseDelayMs?: number;
  stageContext?: string;
  sleepFn?: (ms: number) => Promise<void>;
  logger?: GeminiResilienceLogger;
  client?: GeminiClientLike;
}

function sanitizeSyntaxErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Invalid JSON syntax";
  // Strip any quoted response fragments V8 may embed in SyntaxError.message
  const withoutQuotedPreview = raw.replace(/"[^"]*"/g, '"[redacted]"');
  return withoutQuotedPreview.slice(0, 180);
}

export async function generateStructuredJson<TSchema extends z.ZodTypeAny>(
  options: GenerateStructuredOptions<TSchema>
): Promise<z.infer<TSchema>> {
  const client = options.client ?? createGeminiClient();
  const { primaryModel, fallbackModel } = resolveModels(options);
  const timeoutMs = options.timeoutMs ?? 45_000;
  const logger = options.logger ?? defaultLogger;

  let rawText: string | undefined;
  let finishReason = "UNKNOWN";
  let modelUsed = primaryModel;

  try {
    const resilient = await executeWithResilience(
      async (modelName) => {
        const response = await withTimeout(
          client.models.generateContent({
            model: modelName,
            contents: options.prompt,
            config: {
              systemInstruction: options.systemInstruction,
              temperature: options.temperature ?? 0.2,
              responseMimeType: "application/json",
              ...(options.responseJsonSchema !== undefined
                ? { responseJsonSchema: options.responseJsonSchema }
                : {}),
            },
          }),
          timeoutMs,
          `Gemini API request timed out after ${timeoutMs}ms.`
        );
        return {
          text: response.text,
          finishReason: response.candidates?.[0]?.finishReason ?? "UNKNOWN",
        };
      },
      {
        primaryModel,
        fallbackModel,
        maxRetriesPerModel: options.maxRetriesPerModel ?? 2,
        baseDelayMs: options.baseDelayMs ?? 1_000,
        maxDelayMs: 8_000,
        sleepFn: options.sleepFn ?? defaultSleep,
        logger,
      }
    );
    rawText = resilient.result.text;
    finishReason = resilient.result.finishReason;
    modelUsed = resilient.modelUsed;
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      throw error;
    }
    throw new GeminiServiceError(
      "Gemini API request failed while generating structured output.",
      error,
      modelUsed
    );
  }

  if (!rawText || !rawText.trim()) {
    throw new GeminiServiceError(
      "Gemini returned an empty response.",
      undefined,
      modelUsed
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonText(rawText));
  } catch (error) {
    const safeSyntax = sanitizeSyntaxErrorMessage(error);
    const stagePart = options.stageContext
      ? `, stage="${options.stageContext}"`
      : "";
    logger.warn(
      `[gemini] JSON parse failed (model="${modelUsed}", finishReason="${finishReason}", rawLength=${rawText.length}${stagePart}, syntaxError="${safeSyntax}").`
    );
    throw new GeminiServiceError(
      "Gemini returned invalid JSON that could not be parsed.",
      error,
      modelUsed
    );
  }

  const validated = options.schema.safeParse(parsedJson);
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    throw new GeminiServiceError(
      `Gemini JSON did not match expected schema: ${details}`,
      validated.error,
      modelUsed
    );
  }

  return validated.data;
}

export interface GenerateTextOptions {
  prompt: string;
  systemInstruction: string;
  model?: string;
  fallbackModel?: string | null;
  temperature?: number;
  timeoutMs?: number;
  maxRetriesPerModel?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  logger?: GeminiResilienceLogger;
  client?: GeminiClientLike;
}

export async function generateText(
  options: GenerateTextOptions
): Promise<string> {
  const client = options.client ?? createGeminiClient();
  const { primaryModel, fallbackModel } = resolveModels(options);
  const timeoutMs = options.timeoutMs ?? 45_000;

  try {
    const resilient = await executeWithResilience(
      async (modelName) => {
        const response = await withTimeout(
          client.models.generateContent({
            model: modelName,
            contents: options.prompt,
            config: {
              systemInstruction: options.systemInstruction,
              temperature: options.temperature ?? 0.2,
            },
          }),
          timeoutMs,
          `Gemini API request timed out after ${timeoutMs}ms.`
        );
        return response.text;
      },
      {
        primaryModel,
        fallbackModel,
        maxRetriesPerModel: options.maxRetriesPerModel ?? 2,
        baseDelayMs: options.baseDelayMs ?? 1_000,
        maxDelayMs: 8_000,
        sleepFn: options.sleepFn ?? defaultSleep,
        logger: options.logger ?? defaultLogger,
      }
    );

    const text = resilient.result?.trim();
    if (!text) {
      throw new GeminiServiceError(
        "Gemini returned an empty text response.",
        undefined,
        resilient.modelUsed
      );
    }
    return text;
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      throw error;
    }
    throw new GeminiServiceError("Gemini text generation failed.", error);
  }
}
