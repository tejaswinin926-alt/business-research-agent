import { describe, expect, it } from "vitest";
import {
  VERIFICATION_GENERATION_JSON_SCHEMA,
  verifyBusinessClaims,
} from "@/agents/verification-agent";
import type { GeminiClientLike } from "@/lib/gemini";
import type {
  BusinessAnalysisResult,
  ResearchEvidence,
  SourceReference,
} from "@/types/research";

function makeSources(): SourceReference[] {
  return [
    {
      id: "src-1",
      citationNumber: 1,
      title: "Linear Official",
      url: "https://linear.app/pricing",
      domain: "linear.app",
      sourceTier: "primary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-2",
      citationNumber: 2,
      title: "Contrary Research",
      url: "https://research.contrary.com/deep-dive/linear",
      domain: "research.contrary.com",
      sourceTier: "reputable_secondary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-3",
      citationNumber: 3,
      title: "PitchBook",
      url: "https://tour.pitchbook.com/answers/linear-company-profile",
      domain: "tour.pitchbook.com",
      sourceTier: "reputable_secondary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-4",
      citationNumber: 4,
      title: "Cuspera Aggregator",
      url: "https://www.cuspera.com/products/linear",
      domain: "cuspera.com",
      sourceTier: "weak_secondary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
  ];
}

function makeEvidence(): ResearchEvidence[] {
  return [
    {
      id: "ev-1",
      sourceId: "src-1",
      citationNumber: 1,
      url: "https://linear.app/pricing",
      title: "Linear Official",
      domain: "linear.app",
      snippet: "Free, Basic $10/user/mo, Business $16/user/mo.",
      category: "products",
      query: "site:linear.app pricing",
      sourceTier: "primary",
    },
  ];
}

function makeAnalysis(factStatements: string[]): BusinessAnalysisResult {
  return {
    companyName: "Linear",
    overview: {
      summary: "Linear builds software planning tools.",
      findings: factStatements.map((statement) => ({
        statement,
        classification: "fact" as const,
        citationIds: ["src-1"],
      })),
    },
    productsAndServices: {
      summary: "Issue tracking.",
      findings: [
        {
          statement: "Linear is preferred by developer-first teams.",
          classification: "inference",
          citationIds: ["src-1"],
        },
      ],
    },
    targetCustomers: {
      summary: "Software teams.",
      findings: [
        {
          statement: "Linear serves product engineering teams.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    onlinePresence: {
      websiteStatus: "Active",
      channels: ["Website"],
      findings: [
        {
          statement: "Linear operates linear.app.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    competitors: {
      summary: "Competes with Jira.",
      findings: [
        {
          statement: "Linear competes with Jira.",
          classification: "fact",
          citationIds: ["src-3"],
        },
      ],
    },
    growthOpportunities: [
      {
        id: "opp-1",
        title: "Opp 1",
        summary: "Expand enterprise security.",
        rationale: "Enterprise demand.",
        expectedImpact: "Hypothesis: higher ACV.",
        nextStep: "Publish security guide.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-2",
        title: "Opp 2",
        summary: "Expand AI workflows.",
        rationale: "AI adoption.",
        expectedImpact: "Hypothesis: higher retention.",
        nextStep: "Publish SDK docs.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-3",
        title: "Opp 3",
        summary: "Expand startup templates.",
        rationale: "Bottom-up adoption.",
        expectedImpact: "Hypothesis: more signups.",
        nextStep: "Launch templates.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
    ],
    evidenceGaps: [],
  };
}

describe("Composite-Claim Verification", () => {
  it("1. downgrades to partially_verified when one reputable source supports only 1 of 3 assertions", async () => {
    const analysis = makeAnalysis([
      "Customers include Vercel, Cash App, and Pleo.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2", "src-4"],
                evidenceStrength: "strong",
                explanation: "Vercel is on Contrary Research; others on Cuspera.",
                assertionAssessments: [
                  {
                    assertion: "Vercel is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Cash App is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-4"],
                  },
                  {
                    assertion: "Pleo is a customer",
                    status: "unverified",
                    supportingSourceIds: [],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    const claim1 = result.claims.find((c) => c.id === "claim-1");
    expect(claim1?.verificationStatus).toBe("partially_verified");
    expect(claim1?.citationIds).toEqual(["src-2", "src-4"]);
    expect(claim1?.assertionDetails).toHaveLength(3);
  });

  it("2. marks verified when one primary source supports all assertions", async () => {
    const analysis = makeAnalysis([
      "Linear offers Free, Basic ($10/mo), and Business ($16/mo) plans.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "All tiers confirmed on linear.app/pricing.",
                assertionAssessments: [
                  {
                    assertion: "Free plan offered",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                  {
                    assertion: "Basic plan is $10/mo",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                  {
                    assertion: "Business plan is $16/mo",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    expect(result.claims.find((c) => c.id === "claim-1")?.verificationStatus).toBe(
      "verified"
    );
  });

  it("3. marks verified when different reputable/primary sources collectively support all assertions", async () => {
    const analysis = makeAnalysis([
      "Linear was founded in 2019, serves Vercel, and offers Business at $16/mo.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1", "src-2", "src-3"],
                evidenceStrength: "strong",
                explanation: "Collectively verified across PitchBook, Contrary, and Linear.",
                assertionAssessments: [
                  {
                    assertion: "Founded in 2019",
                    status: "verified",
                    supportingSourceIds: ["src-3"],
                  },
                  {
                    assertion: "Serves Vercel",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Business is $16/mo",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    expect(result.claims.find((c) => c.id === "claim-1")?.verificationStatus).toBe(
      "verified"
    );
  });

  it("4. downgrades to partially_verified when one assertion has no evidence (even if model marked it verified)", async () => {
    const analysis = makeAnalysis([
      "Linear is headquartered in San Francisco and has 99% retention.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-3"],
                evidenceStrength: "strong",
                explanation: "HQ verified.",
                assertionAssessments: [
                  {
                    assertion: "Headquartered in San Francisco",
                    status: "verified",
                    supportingSourceIds: ["src-3"],
                  },
                  {
                    assertion: "Has 99% retention",
                    status: "verified",
                    supportingSourceIds: [],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    const claim1 = result.claims.find((c) => c.id === "claim-1");
    expect(claim1?.verificationStatus).toBe("partially_verified");
    expect(claim1?.assertionDetails?.[1].status).toBe("unverified");
  });

  it("5. marks entire composite claim contradicted when one assertion has conflicting pricing evidence", async () => {
    const analysis = makeAnalysis([
      "Linear offers a Free tier and Basic at $8/user/month.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "partially_verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "moderate",
                explanation: "Basic is $10/user/month on linear.app/pricing, conflicting with $8.",
                assertionAssessments: [
                  {
                    assertion: "Free tier offered",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                  {
                    assertion: "Basic is $8/user/month",
                    status: "contradicted",
                    supportingSourceIds: ["src-1"],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    expect(result.claims.find((c) => c.id === "claim-1")?.verificationStatus).toBe(
      "contradicted"
    );
    expect(result.summary.contradictedCount).toBe(1);
  });

  it("6. downgrades to partially_verified when weak-secondary-only evidence supports one assertion", async () => {
    const analysis = makeAnalysis([
      "Linear offers Business at $16/mo and serves Cash App.",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1", "src-4"],
                evidenceStrength: "strong",
                explanation: "Business $16/mo on primary; Cash App on Cuspera.",
                assertionAssessments: [
                  {
                    assertion: "Business is $16/mo",
                    status: "verified",
                    supportingSourceIds: ["src-1"],
                  },
                  {
                    assertion: "Serves Cash App",
                    status: "verified",
                    supportingSourceIds: ["src-4"],
                  },
                ],
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    const claim1 = result.claims.find((c) => c.id === "claim-1");
    expect(claim1?.verificationStatus).toBe("partially_verified");
    expect(claim1?.assertionDetails?.[1].status).toBe("partially_verified");
  });

  it("7. excludes inferences and recommendations from factual verification counts", async () => {
    const analysis = makeAnalysis(["Linear is headquartered in San Francisco."]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-3"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-2",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Inference.",
              },
              {
                claimId: "claim-3",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-5",
                verificationStatus: "verified",
                supportingSourceIds: ["src-3"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-6",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Recommendation.",
              },
              {
                claimId: "claim-7",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Recommendation.",
              },
              {
                claimId: "claim-8",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Recommendation.",
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );

    // 4 factual claims verified (claim-1, 3, 4, 5); inference (claim-2) & 3 recommendations excluded
    expect(result.summary.verifiedCount).toBe(4);
    expect(result.summary.partiallyVerifiedCount).toBe(0);
    expect(result.claims.find((c) => c.id === "claim-2")?.verificationStatus).toBe(
      "partially_verified"
    );
  });

  it("8. passes simplified responseJsonSchema (without min/max constraints) and explicit assertionAssessments example", async () => {
    const schemaStr = JSON.stringify(VERIFICATION_GENERATION_JSON_SCHEMA);
    expect(schemaStr).not.toContain('"minLength"');
    expect(schemaStr).not.toContain('"maxLength"');
    expect(schemaStr).not.toContain('"minItems"');
    expect(schemaStr).not.toContain('"maxItems"');
    expect(schemaStr).toContain('"assertionAssessments"');

    let capturedResponseJsonSchema: unknown;
    let capturedPrompt = "";

    const analysis = makeAnalysis([
      "Pricing tiers: Basic ($10/user/month) and Business ($16/user/month).",
    ]);
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async ({ contents, config }) => {
          capturedPrompt = contents;
          capturedResponseJsonSchema = config?.responseJsonSchema;
          return {
            text: JSON.stringify({
              assessments: [
                {
                  claimId: "claim-1",
                  verificationStatus: "verified",
                  supportingSourceIds: ["src-1"],
                  evidenceStrength: "strong",
                  explanation: "Both pricing tiers verified by official pricing page.",
                  assertionAssessments: [
                    {
                      assertion: "Basic ($10/user/month)",
                      status: "verified",
                      supportingSourceIds: ["src-1"],
                    },
                    {
                      assertion: "Business ($16/user/month)",
                      status: "verified",
                      supportingSourceIds: ["src-1"],
                    },
                  ],
                },
              ],
              limitations: [],
            }),
          };
        },
      },
    };

    const result = await verifyBusinessClaims(
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );

    expect(capturedResponseJsonSchema).toEqual(VERIFICATION_GENERATION_JSON_SCHEMA);
    expect(capturedPrompt).toContain("Example composite assessment:");
    expect(result.claims.find((c) => c.id === "claim-1")?.verificationStatus).toBe(
      "verified"
    );
    expect(
      result.claims.find((c) => c.id === "claim-1")?.assertionDetails
    ).toHaveLength(2);
  });
});
