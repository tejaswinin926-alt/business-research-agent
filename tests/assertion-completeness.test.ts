import { describe, expect, it } from "vitest";
import {
  detectCompositeFactualClaim,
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
      title: "Casestudies Aggregator",
      url: "https://www.casestudies.com/company/linear",
      domain: "casestudies.com",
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
      snippet: "Linear is trusted by product teams.",
      category: "overview",
      query: "Linear",
      sourceTier: "primary",
    },
  ];
}

function makeAnalysis(statement: string): BusinessAnalysisResult {
  return {
    companyName: "Linear",
    overview: {
      summary: "Linear builds software planning tools.",
      findings: [
        {
          statement,
          classification: "fact",
          citationIds: ["src-2", "src-4"],
        },
      ],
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
          statement: "Linear operates linear.app.",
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
          statement: "Linear hosts public docs.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    competitors: {
      summary: "Jira.",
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
        summary: "Expand security.",
        rationale: "Enterprise demand.",
        expectedImpact: "Hypothesis: higher ACV.",
        nextStep: "Publish security page.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-2",
        title: "Opp 2",
        summary: "Expand AI.",
        rationale: "AI adoption.",
        expectedImpact: "Hypothesis: higher retention.",
        nextStep: "Publish SDK.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-3",
        title: "Opp 3",
        summary: "Expand templates.",
        rationale: "Bottom-up growth.",
        expectedImpact: "Hypothesis: more signups.",
        nextStep: "Launch templates.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
    ],
    evidenceGaps: [],
  };
}

describe("Assertion Assessment Completeness Guardrails", () => {
  it("1. downgrades multi-entity claim with missing assertionAssessments (Linear claim-8 regression)", async () => {
    const analysis = makeAnalysis(
      "Prominent corporate customers utilizing Linear include technology companies such as Vercel, Ramp, Retool, and Cash App."
    );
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
                explanation: "Customer list confirmed.",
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
    expect(claim1?.verificationNotes).toContain("requires assertion-level assessments");
  });

  it("2. downgrades multi-entity claim with incomplete assertion coverage", async () => {
    const analysis = makeAnalysis(
      "Prominent customers include Vercel, Ramp, Retool, and Cash App."
    );
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Checked two customers.",
                assertionAssessments: [
                  {
                    assertion: "Vercel is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Ramp is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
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
    expect(claim1?.verificationNotes).toContain("incomplete assertion coverage");
  });

  it("3. rejects malformed/fabricated source IDs inside assertionAssessments", async () => {
    const analysis = makeAnalysis(
      "Customers include Vercel, Ramp, and Retool."
    );
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Checked customers.",
                assertionAssessments: [
                  {
                    assertion: "Vercel is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Ramp is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-fabricated"],
                  },
                  {
                    assertion: "Retool is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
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
    expect(claim1?.rejectedCitationIds).toContain("src-fabricated");
  });

  it("4. downgrades when one reputable source and one weak source support different entities", async () => {
    const analysis = makeAnalysis(
      "Customers include Vercel, Ramp, and Cash App."
    );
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
                explanation: "Customers supported.",
                assertionAssessments: [
                  {
                    assertion: "Vercel is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Ramp is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Cash App is a customer",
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
    expect(result.claims.find((c) => c.id === "claim-1")?.verificationStatus).toBe(
      "partially_verified"
    );
  });

  it("5. allows VERIFIED when multiple reputable sources collectively support every assertion", async () => {
    const analysis = makeAnalysis(
      "Linear serves Vercel, competes with Jira, and offers Business at $16/mo."
    );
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
                explanation: "All three verified by authoritative sources.",
                assertionAssessments: [
                  {
                    assertion: "Linear serves Vercel",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Linear competes with Jira",
                    status: "verified",
                    supportingSourceIds: ["src-3"],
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

  it("6. does NOT over-classify simple single-assertion claims without assertionAssessments", async () => {
    expect(
      detectCompositeFactualClaim("Linear is headquartered in San Francisco, California.")
        .isComposite
    ).toBe(false);

    const analysis = makeAnalysis(
      "Linear is headquartered in San Francisco, California."
    );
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
                explanation: "Confirmed on PitchBook.",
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

  it("7. treats empty assertionAssessments ([]) on a composite claim as missing", async () => {
    const analysis = makeAnalysis(
      "Linear raised $134 million total including an $82 million Series C."
    );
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
                explanation: "Funding verified.",
                assertionAssessments: [],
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
      "partially_verified"
    );
  });

  it("8. marks unrelated assertion assessments as unverified and downgrades the claim", async () => {
    const analysis = makeAnalysis(
      "Customers include Vercel, Ramp, and Retool."
    );
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Verified.",
                assertionAssessments: [
                  {
                    assertion: "Vercel is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    assertion: "Ramp is a customer",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
                  },
                  {
                    // Completely unrelated assertion text!
                    assertion: "Mars rover launched successfully",
                    status: "verified",
                    supportingSourceIds: ["src-2"],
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
    expect(claim1?.assertionDetails?.[2].status).toBe("unverified");
  });

  it("9. keeps inferences and recommendations excluded from factual verification counts", async () => {
    const analysis = makeAnalysis("Linear operates linear.app.");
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
    expect(result.summary.verifiedCount).toBe(4);
    expect(result.summary.partiallyVerifiedCount).toBe(0);
    expect(result.claims.find((c) => c.id === "claim-2")?.verificationStatus).toBe(
      "partially_verified"
    );
  });
});
