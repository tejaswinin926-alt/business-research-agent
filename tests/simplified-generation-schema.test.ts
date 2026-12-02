import { describe, expect, it } from "vitest";
import {
  BUSINESS_ANALYSIS_GENERATION_JSON_SCHEMA,
  analyzeBusinessEvidence,
  businessAnalysisResponseSchema,
} from "@/agents/business-analyst";
import { GeminiServiceError, type GeminiClientLike } from "@/lib/gemini";

function collectKeysRecursive(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) collectKeysRecursive(item, found);
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      found.add(k);
      collectKeysRecursive(v, found);
    }
  }
  return found;
}

describe("Simplified Gemini Generation Schema (Approach A)", () => {
  it("preserves all 7 top-level properties, required fields, nested structures, and fact/inference enum", () => {
    const props = BUSINESS_ANALYSIS_GENERATION_JSON_SCHEMA.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(Object.keys(props)).toEqual([
      "overview",
      "productsAndServices",
      "targetCustomers",
      "onlinePresence",
      "competitors",
      "growthOpportunities",
      "evidenceGaps",
    ]);

    expect(BUSINESS_ANALYSIS_GENERATION_JSON_SCHEMA.required).toEqual([
      "overview",
      "productsAndServices",
      "targetCustomers",
      "onlinePresence",
      "competitors",
      "growthOpportunities",
      "evidenceGaps",
    ]);

    const overviewProps = props.overview.properties as Record<
      string,
      Record<string, unknown>
    >;
    const findingItems = overviewProps.findings.items as Record<string, unknown>;
    const findingProps = findingItems.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(findingProps.classification.enum).toEqual(["fact", "inference"]);
  });

  it("removes only generation-time complexity constraints (minLength, maxLength, minItems, maxItems)", () => {
    const allKeys = collectKeysRecursive(BUSINESS_ANALYSIS_GENERATION_JSON_SCHEMA);
    expect(allKeys.has("minLength")).toBe(false);
    expect(allKeys.has("maxLength")).toBe(false);
    expect(allKeys.has("minItems")).toBe(false);
    expect(allKeys.has("maxItems")).toBe(false);
  });

  it("preserves full Zod schema strictness for lengths, array sizes, missing fields, and enums", () => {
    const baseValid = {
      overview: {
        summary: "Linear builds software planning tools.",
        findings: [
          {
            statement: "Linear provides issue tracking.",
            classification: "fact",
            citationIds: ["src-1"],
          },
        ],
      },
      productsAndServices: {
        summary: "Issue tracking and roadmaps.",
        findings: [
          {
            statement: "Linear includes cycles and roadmaps.",
            classification: "fact",
            citationIds: ["src-1"],
          },
        ],
      },
      targetCustomers: {
        summary: "Software engineering teams.",
        findings: [
          {
            statement: "Targets modern product teams.",
            classification: "inference",
            citationIds: ["src-1"],
          },
        ],
      },
      onlinePresence: {
        websiteStatus: "Active at linear.app",
        channels: ["Website"],
        findings: [
          {
            statement: "Maintains linear.app.",
            classification: "fact",
            citationIds: ["src-1"],
          },
        ],
      },
      competitors: {
        summary: "Competes with Jira.",
        findings: [
          {
            statement: "Competes in issue tracking.",
            classification: "inference",
            citationIds: ["src-1"],
          },
        ],
      },
      growthOpportunities: [
        {
          title: "Enterprise Security",
          summary: "Expand compliance documentation.",
          rationale: "Supports enterprise adoption.",
          expectedImpact: "Hypothesis: higher ACV.",
          nextStep: "Publish security page.",
          evidenceCitationIds: ["src-1"],
        },
        {
          title: "AI Workflows",
          summary: "Expand coding agent docs.",
          rationale: "Supports AI adoption.",
          expectedImpact: "Hypothesis: deeper usage.",
          nextStep: "Publish SDK guide.",
          evidenceCitationIds: ["src-1"],
        },
        {
          title: "Startup Templates",
          summary: "Offer starter workflow packs.",
          rationale: "Reduces onboarding time.",
          expectedImpact: "Hypothesis: higher activation.",
          nextStep: "Launch template gallery.",
          evidenceCitationIds: ["src-1"],
        },
      ],
      evidenceGaps: ["Revenue is undisclosed."],
    };

    expect(businessAnalysisResponseSchema.safeParse(baseValid).success).toBe(true);

    // Invalid string length (< 10 chars on overview.summary)
    const shortSummary = structuredClone(baseValid);
    shortSummary.overview.summary = "Too short";
    expect(businessAnalysisResponseSchema.safeParse(shortSummary).success).toBe(
      false
    );

    // Invalid array size (2 growth opportunities instead of 3)
    const twoOpps = structuredClone(baseValid);
    twoOpps.growthOpportunities = twoOpps.growthOpportunities.slice(0, 2);
    expect(businessAnalysisResponseSchema.safeParse(twoOpps).success).toBe(false);

    // Invalid enum value
    const badEnum = structuredClone(baseValid);
    badEnum.overview.findings[0].classification = "recommendation";
    expect(businessAnalysisResponseSchema.safeParse(badEnum).success).toBe(false);
  });

  it("passes simplified responseJsonSchema to Gemini and keeps JSON parse vs Zod errors distinct", async () => {
    let capturedSchema: unknown;
    const parseFailClient: GeminiClientLike = {
      models: {
        generateContent: async ({ config }) => {
          capturedSchema = config?.responseJsonSchema;
          return { text: "{broken json" };
        },
      },
    };

    await expect(
      analyzeBusinessEvidence(
        {
          input: { companyName: "Linear" },
          sources: [
            {
              id: "src-1",
              citationNumber: 1,
              title: "Linear",
              url: "https://linear.app",
              domain: "linear.app",
            },
          ],
          evidence: [
            {
              id: "ev-1",
              sourceId: "src-1",
              citationNumber: 1,
              url: "https://linear.app",
              title: "Linear",
              domain: "linear.app",
              snippet: "Linear builds software planning tools.",
              category: "overview",
              query: "Linear",
            },
          ],
        },
        { geminiClient: parseFailClient }
      )
    ).rejects.toThrow("Gemini returned invalid JSON that could not be parsed.");

    expect(capturedSchema).toEqual(BUSINESS_ANALYSIS_GENERATION_JSON_SCHEMA);

    const zodFailClient: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({ overview: { summary: "short", findings: [] } }),
        }),
      },
    };

    await expect(
      analyzeBusinessEvidence(
        {
          input: { companyName: "Linear" },
          sources: [
            {
              id: "src-1",
              citationNumber: 1,
              title: "Linear",
              url: "https://linear.app",
              domain: "linear.app",
            },
          ],
          evidence: [
            {
              id: "ev-1",
              sourceId: "src-1",
              citationNumber: 1,
              url: "https://linear.app",
              title: "Linear",
              domain: "linear.app",
              snippet: "Linear builds software planning tools.",
              category: "overview",
              query: "Linear",
            },
          ],
        },
        { geminiClient: zodFailClient }
      )
    ).rejects.toThrow(GeminiServiceError);
  });
});
