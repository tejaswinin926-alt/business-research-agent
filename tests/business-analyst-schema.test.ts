import { describe, expect, it } from "vitest";
import {
  analyzeBusinessEvidence,
  businessAnalysisResponseSchema,
} from "@/agents/business-analyst";
import type { GeminiClientLike } from "@/lib/gemini";

function makeValidPayload() {
  return {
    overview: {
      summary: "Linear builds software issue tracking and planning tools.",
      findings: [
        {
          statement: "Linear provides issue tracking for software teams.",
          classification: "fact" as const,
          citationIds: ["src-1"],
        },
      ],
    },
    productsAndServices: {
      summary: "Core offerings include issue tracking, cycles, and roadmaps.",
      findings: [
        {
          statement: "Linear includes project roadmaps and cycle workflows.",
          classification: "fact" as const,
          citationIds: ["src-1"],
        },
      ],
    },
    targetCustomers: {
      summary: "Serves software engineering and product management teams.",
      findings: [
        {
          statement: "Targets modern product development organizations.",
          classification: "inference" as const,
          citationIds: ["src-1"],
        },
      ],
    },
    onlinePresence: {
      websiteStatus: "Active official website at linear.app",
      channels: ["Website", "Changelog"],
      findings: [
        {
          statement: "Publishes regular changelog updates on linear.app.",
          classification: "fact" as const,
          citationIds: ["src-1"],
        },
      ],
    },
    competitors: {
      summary: "Competes with Jira and Shortcut in software planning.",
      findings: [
        {
          statement: "Positioned against legacy issue trackers like Jira.",
          classification: "inference" as const,
          citationIds: ["src-1"],
        },
      ],
    },
    growthOpportunities: [
      {
        id: "opp-1",
        title: "Enterprise Governance",
        summary: "Expand compliance and audit controls for large buyers.",
        rationale: "Supports upmarket enterprise adoption.",
        expectedImpact: "Higher enterprise conversion.",
        nextStep: "Publish security and compliance documentation.",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-2",
        title: "Cross-Team Templates",
        summary: "Offer workflow templates for design and operations teams.",
        rationale: "Increases seat expansion across adjacent functions.",
        expectedImpact: "Broader multi-team retention.",
        nextStep: "Launch a curated workflow template gallery.",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-3",
        title: "CI/CD Integrations",
        summary: "Deepen integrations with deployment and incident tools.",
        rationale: "Embeds Linear into daily engineering automation.",
        expectedImpact: "Stronger workflow stickiness.",
        nextStep: "Prioritize top requested DevOps connectors.",
        evidenceCitationIds: ["src-1"],
      },
    ],
    evidenceGaps: ["Private revenue and headcount figures are undisclosed."],
  };
}

describe("Business Analyst: Nested Structured Output & Schema Validation", () => {
  it("accepts valid nested Business Analyst JSON and includes explicit shape in prompt", async () => {
    const payload = makeValidPayload();
    expect(businessAnalysisResponseSchema.safeParse(payload).success).toBe(true);

    let capturedPrompt = "";
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async ({ contents }) => {
          capturedPrompt = contents;
          return { text: JSON.stringify(payload) };
        },
      },
    };

    const result = await analyzeBusinessEvidence(
      {
        input: { companyName: "Linear", websiteUrl: "https://linear.app" },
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
            snippet: "Linear is a purpose-built tool for planning and building products.",
            category: "overview",
            query: "Linear overview",
          },
        ],
      },
      { geminiClient: mockGemini }
    );

    expect(capturedPrompt).toContain('"websiteStatus"');
    expect(capturedPrompt).toContain('"expectedImpact"');
    expect(capturedPrompt).toContain('"evidenceGaps"');
    expect(result.growthOpportunities).toHaveLength(3);
  });

  it("rejects missing required nested properties", () => {
    const missingOverviewSummary = makeValidPayload();
    // @ts-expect-error testing missing required property
    delete missingOverviewSummary.overview.summary;
    expect(
      businessAnalysisResponseSchema.safeParse(missingOverviewSummary).success
    ).toBe(false);

    const missingNextStep = makeValidPayload();
    // @ts-expect-error testing missing required growth opportunity field
    delete missingNextStep.growthOpportunities[0].nextStep;
    expect(
      businessAnalysisResponseSchema.safeParse(missingNextStep).success
    ).toBe(false);
  });

  it("rejects incorrect evidenceGaps structure (e.g., object instead of string array)", () => {
    const badEvidenceGaps = {
      ...makeValidPayload(),
      evidenceGaps: { revenue: "undisclosed" },
    };

    expect(
      businessAnalysisResponseSchema.safeParse(badEvidenceGaps).success
    ).toBe(false);
  });

  it("rejects invalid enum values and non-3 growthOpportunities length", () => {
    const badClassification = makeValidPayload();
    badClassification.overview.findings[0].classification =
      "recommendation" as unknown as "fact";
    expect(
      businessAnalysisResponseSchema.safeParse(badClassification).success
    ).toBe(false);

    const twoOpportunities = makeValidPayload();
    twoOpportunities.growthOpportunities =
      twoOpportunities.growthOpportunities.slice(0, 2);
    expect(
      businessAnalysisResponseSchema.safeParse(twoOpportunities).success
    ).toBe(false);
  });

  it("enforces citationId array type and filters unknown source IDs", async () => {
    const badCitationType = makeValidPayload();
    // @ts-expect-error testing invalid citationIds type
    badCitationType.overview.findings[0].citationIds = "src-1";
    expect(
      businessAnalysisResponseSchema.safeParse(badCitationType).success
    ).toBe(false);

    const payloadWithUnknownCite = makeValidPayload();
    payloadWithUnknownCite.overview.findings[0].citationIds = [
      "src-1",
      "src-unknown",
    ];
    payloadWithUnknownCite.growthOpportunities[0].evidenceCitationIds = [
      "src-fake",
      "src-1",
    ];

    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify(payloadWithUnknownCite),
        }),
      },
    };

    const result = await analyzeBusinessEvidence(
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
      { geminiClient: mockGemini }
    );

    expect(result.overview.findings[0].citationIds).toEqual(["src-1"]);
    expect(result.growthOpportunities[0].evidenceCitationIds).toEqual([
      "src-1",
    ]);
  });
});
