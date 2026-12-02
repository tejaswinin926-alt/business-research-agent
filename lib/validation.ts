import { z } from "zod";

const PLACEHOLDER_VALUES = new Set([
  "your_gemini_api_key_here",
  "your_tavily_api_key_here",
  "changeme",
  "replace_me",
]);

function isNonPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 8 && !PLACEHOLDER_VALUES.has(trimmed.toLowerCase());
}

export const serverEnvSchema = z.object({
  GEMINI_API_KEY: z
    .string({ error: "GEMINI_API_KEY is required." })
    .trim()
    .refine(isNonPlaceholderSecret, {
      message:
        "GEMINI_API_KEY must be a valid server-side API key (not a placeholder).",
    }),
  TAVILY_API_KEY: z
    .string({ error: "TAVILY_API_KEY is required." })
    .trim()
    .refine(isNonPlaceholderSecret, {
      message:
        "TAVILY_API_KEY must be a valid server-side API key (not a placeholder).",
    }),
  GEMINI_MODEL: z
    .string()
    .trim()
    .min(1)
    .optional()
    .default("gemini-3.8-flash"),
  GEMINI_FALLBACK_MODEL: z
    .string()
    .trim()
    .min(1)
    .optional()
    .default("gemini-3.5-flash-lite"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Server environment validation failed: ${issues.join(" ")}`);
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/**
 * Validates server-side environment variables on demand.
 * Never call this from client components.
 */
export function getServerEnv(
  envSource: Record<string, string | undefined> = process.env
): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error(
      "getServerEnv() must only be called on the server to protect API credentials."
    );
  }

  const parsed = serverEnvSchema.safeParse({
    GEMINI_API_KEY: envSource.GEMINI_API_KEY,
    TAVILY_API_KEY: envSource.TAVILY_API_KEY,
    GEMINI_MODEL: envSource.GEMINI_MODEL || undefined,
    GEMINI_FALLBACK_MODEL: envSource.GEMINI_FALLBACK_MODEL || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const key = issue.path.join(".") || "env";
      return `${key}: ${issue.message}`;
    });
    throw new EnvValidationError(issues);
  }

  return parsed.data;
}

export const researchInputSchema = z.object({
  companyName: z
    .string({ error: "Company name is required." })
    .trim()
    .min(2, "Company name must be at least 2 characters.")
    .max(120, "Company name must be 120 characters or fewer."),
  websiteUrl: z
    .string()
    .trim()
    .url("Website URL must be a valid http(s) URL.")
    .refine(
      (url) => url.startsWith("https://") || url.startsWith("http://"),
      "Website URL must use http:// or https://."
    )
    .optional()
    .or(z.literal("").transform(() => undefined)),
  industryHint: z
    .string()
    .trim()
    .max(100, "Industry hint must be 100 characters or fewer.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export type ValidatedResearchInput = z.infer<typeof researchInputSchema>;
