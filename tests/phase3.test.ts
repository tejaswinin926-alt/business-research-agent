import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  EnvValidationError,
  getServerEnv,
  researchInputSchema,
} from "@/lib/validation";
import {
  GeminiServiceError,
  generateStructuredJson,
  type GeminiClientLike,
} from "@/lib/gemini";
import {
  TavilyServiceError,
  extractDomain,
  sanitizeWebSnippet,
  searchCompanyEvidence,
  type TavilyClientLike,
} from "@/lib/tavily";

describe("Phase 3: Environment and input validation", () => {
  it("throws EnvValidationError when API keys are missing", () => {
    expect(() => getServerEnv({})).toThrow(EnvValidationError);
  });

  it("rejects placeholder API keys from .env.example", () => {
    expect(() =>
      getServerEnv({
        GEMINI_API_KEY: "your_gemini_api_key_here",
        TAVILY_API_KEY: "your_tavily_api_key_here",
      })
    ).toThrow(EnvValidationError);
  });

  it("returns validated env with default GEMINI_MODEL", () => {
    const env = getServerEnv({
      GEMINI_API_KEY: "test-gemini-key-12345",
      TAVILY_API_KEY: "test-tavily-key-12345",
    });

    expect(env.GEMINI_API_KEY).toBe("test-gemini-key-12345");
    expect(env.TAVILY_API_KEY).toBe("test-tavily-key-12345");
    expect(env.GEMINI_MODEL).toBe("gemini-3.8-flash");
    expect(env.GEMINI_FALLBACK_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it("validates research input and rejects invalid values", () => {
    const valid = researchInputSchema.parse({
      companyName: "  Stripe  ",
      websiteUrl: "https://stripe.com",
      industryHint: "Fintech",
    });
    expect(valid.companyName).toBe("Stripe");

    expect(() => researchInputSchema.parse({ companyName: "A" })).toThrow();
    expect(() =>
      researchInputSchema.parse({
        companyName: "Stripe",
        websiteUrl: "ftp://stripe.com",
      })
    ).toThrow();
  });
});

describe("Phase 3: Gemini structured output wrapper", () => {
  const sampleSchema = z.object({
    company: z.string(),
    queries: z.array(z.string()).min(1),
  });

  it("parses and validates fenced JSON responses", async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: '```json\n{"company":"Notion","queries":["Notion products"]}\n```',
        }),
      },
    };

    const result = await generateStructuredJson({
      prompt: "Plan research",
      systemInstruction: "Return JSON",
      schema: sampleSchema,
      client: mockClient,
    });

    expect(result).toEqual({
      company: "Notion",
      queries: ["Notion products"],
    });
  });

  it("throws GeminiServiceError when output does not match schema", async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: '{"company":"Notion","queries":[]}',
        }),
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Plan research",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client: mockClient,
      })
    ).rejects.toThrow(GeminiServiceError);
  });

  it("throws GeminiServiceError when API call rejects", async () => {
    const failingClient: GeminiClientLike = {
      models: {
        generateContent: async () => {
          throw new Error("Network timeout");
        },
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Plan research",
        systemInstruction: "Return JSON",
        schema: sampleSchema,
        client: failingClient,
      })
    ).rejects.toThrow(GeminiServiceError);
  });
});

describe("Phase 3: Tavily search wrapper", () => {
  it("extracts domains and sanitizes snippets", () => {
    expect(extractDomain("https://www.linear.app/features")).toBe("linear.app");
    expect(sanitizeWebSnippet("  Hello   world \n  test  ")).toBe(
      "Hello world test"
    );
  });

  it("normalizes Tavily results and skips incomplete entries", async () => {
    const mockTavily: TavilyClientLike = {
      search: async () => ({
        query: "Linear app",
        results: [
          {
            title: "Linear — Plan and build products",
            url: "https://linear.app",
            content: "Linear   is a purpose-built   tool for modern product teams.",
            score: 0.94,
            publishedDate: "2026-01-10",
          },
          {
            title: "Missing content",
            url: "https://example.com/empty",
            content: "   ",
          },
        ],
      }),
    };

    const results = await searchCompanyEvidence("Linear app", {
      client: mockTavily,
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({
      title: "Linear — Plan and build products",
      url: "https://linear.app",
      domain: "linear.app",
      snippet: "Linear is a purpose-built tool for modern product teams.",
      score: 0.94,
      publishedDate: "2026-01-10",
    });
  });

  it("throws TavilyServiceError on empty query or API failure", async () => {
    await expect(searchCompanyEvidence("   ")).rejects.toThrow(
      TavilyServiceError
    );

    const failingTavily: TavilyClientLike = {
      search: async () => {
        throw new Error("401 Unauthorized");
      },
    };

    await expect(
      searchCompanyEvidence("Stripe", { client: failingTavily })
    ).rejects.toThrow(TavilyServiceError);
  });
});
