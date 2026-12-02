import { describe, expect, it } from "vitest";
import {
  VerificationAgentError,
  verifyBusinessClaims,
} from "@/agents/verification-agent";
import {
  normalizeEvidenceCollection,
  validateCitationIds,
  verifyCitationUrlIntegrity,
} from "@/lib/citations";
import { runResearchOrchestration } from "@/lib/orchestrator";
import type { GeminiClientLike } from "@/lib/gemini";
import type { TavilyClientLike } from "@/lib/tavily";
import type {
  BusinessAnalysisResult,
  ResearchEvidence,
  SourceReference,
  WebResearchResult,
} from "@/types/research";

function makeSampleSources(): SourceReference[] {
  return [
    {
      id: "src-1",
      citationNumber: 1,
      title: "Acme Official Site",
      url: "https://acme.example.com",
      domain: "acme.example.com",
      sourceTier: "primary",
      publishedDate: "2026-01-15",
      score: 0.96,
    },
    {
      id: "src-2",
      citationNumber: 2,
      title: "Acme Product Docs",
      url: "https://docs.acme.example.com",
      domain: "docs.acme.example.com",
      sourceTier: "primary",
      score: 0.89,
    },
  ];
}

function makeSampleEvidence(): ResearchEvidence[] {
  return [
    {
      id: "ev-1",
      sourceId: "src-1",
      citationNumber: 1,
      url: "https://acme.example.com",
      title: "Acme Official Site",
      domain: "acme.example.com",
      snippet: "Acme provides cloud workflow automation for mid-market teams.",
      category: "overview",
      query: "Acme overview",
    },
    {
      id: "ev-2",
      sourceId: "src-2",
      citationNumber: 2,
      url: "https://docs.acme.example.com",
      title: "Acme Product Docs",
      domain: "docs.acme.example.com",
      snippet: "Acme supports REST webhooks and role-based access control.",
      category: "products",
      query: "Acme products",
    },
  ];
}

function makeSampleAnalysis(): BusinessAnalysisResult {
  return {
    companyName: "Acme",
    overview: {
      summary: "Acme builds workflow automation software.",
      findings: [
        {
          statement: "Acme provides cloud workflow automation for mid-market teams.",
          classification: "fact",
          citationIds: ["src-1"],
        },
        {
          statement: "Acme has 5,000 enterprise customers globally.",
          classification: "fact",
          citationIds: ["src-999"],
        },
      ],
    },
    productsAndServices: {
      summary: "Acme offers workflow automation and API webhooks.",
      findings: [
        {
          statement: "Acme supports REST webhooks and enterprise SSO.",
          classification: "fact",
          citationIds: ["src-2"],
        },
      ],
    },
    targetCustomers: {
      summary: "Mid-market operations teams.",
      findings: [
        {
          statement: "Acme primarily targets operations leaders.",
          classification: "inference",
          citationIds: ["src-1"],
        },
      ],
    },
    onlinePresence: {
      websiteStatus: "Active website and documentation",
      channels: ["Website", "Docs"],
      findings: [
        {
          statement: "Acme hosts public technical documentation.",
          classification: "fact",
          citationIds: ["src-2"],
        },
      ],
    },
    competitors: {
      summary: "Competes in workflow automation.",
      findings: [
        {
          statement: "Acme is the market leader with 40% share.",
          classification: "fact",
          citationIds: [],
        },
      ],
    },
    growthOpportunities: [
      {
        id: "opp-1",
        title: "Self-Serve Templates",
        summary: "Launch prebuilt workflow templates.",
        rationale: "Reduces onboarding friction.",
        expectedImpact: "Faster activation.",
        nextStep: "Publish template library.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-2",
        title: "Partner Integrations",
        summary: "Expand webhook partner connectors.",
        rationale: "Builds on existing REST webhook support.",
        expectedImpact: "Broader ecosystem reach.",
        nextStep: "Prioritize top 5 CRM connectors.",
        classification: "recommendation",
        evidenceCitationIds: ["src-2"],
      },
      {
        id: "opp-3",
        title: "Compliance Packaging",
        summary: "Highlight RBAC for regulated buyers.",
        rationale: "Leverages existing RBAC capability.",
        expectedImpact: "Higher mid-market conversion.",
        nextStep: "Add security overview page.",
        classification: "recommendation",
        evidenceCitationIds: ["src-2"],
      },
    ],
    evidenceGaps: ["Customer count and market share are not publicly disclosed."],
  };
}

describe("Phase 5: Evidence normalization & citation integrity", () => {
  it("deduplicates duplicate sources and preserves original metadata", () => {
    const raw: WebResearchResult = {
      sources: [
        {
          id: "src-1",
          citationNumber: 1,
          title: "Acme Official",
          url: "https://acme.example.com/?utm_source=google",
          domain: "acme.example.com",
          publishedDate: "2026-01-15",
          score: 0.95,
        },
        {
          id: "src-2",
          citationNumber: 2,
          title: "Acme Official Duplicate",
          url: "https://acme.example.com/",
          domain: "acme.example.com",
          score: 0.91,
        },
      ],
      evidence: [
        {
          id: "ev-1",
          sourceId: "src-1",
          citationNumber: 1,
          url: "https://acme.example.com/?utm_source=google",
          title: "Acme Official",
          domain: "acme.example.com",
          snippet: "Acme provides cloud workflow automation.",
          category: "overview",
          query: "Acme",
        },
        {
          id: "ev-2",
          sourceId: "src-2",
          citationNumber: 2,
          url: "https://acme.example.com/",
          title: "Acme Official Duplicate",
          domain: "acme.example.com",
          snippet: "Acme   provides cloud workflow automation.",
          category: "products",
          query: "Acme products",
        },
      ],
      failedQueries: [],
    };

    const normalized = normalizeEvidenceCollection(raw);
    expect(normalized.sources).toHaveLength(1);
    expect(normalized.sources[0].publishedDate).toBe("2026-01-15");
    expect(normalized.evidence).toHaveLength(1);
    expect(normalized.evidence[0].sourceId).toBe("src-1");
  });

  it("validates source IDs and rejects unknown or fabricated IDs", () => {
    const sources = makeSampleSources();
    const check = validateCitationIds(["src-1", "src-fake", "src-2", "src-1"], sources);

    expect(check.validIds).toEqual(["src-1", "src-2"]);
    expect(check.invalidIds).toEqual(["src-fake"]);
  });

  it("verifies citation URL integrity against retrieved Tavily URLs", () => {
    const sources = makeSampleSources();
    const retrieved = new Set(["https://acme.example.com"]);
    const integrity = verifyCitationUrlIntegrity(sources, retrieved);

    expect(integrity.valid).toBe(false);
    expect(integrity.invalidUrls).toEqual(["https://docs.acme.example.com"]);
  });
});

describe("Phase 5: Verification Agent", () => {
  it("handles supported, partially_verified, contradicted, unverified, fabricated IDs, and missing citations", async () => {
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
                explanation: "Directly supported by Acme Official Site.",
              },
              {
                claimId: "claim-2",
                verificationStatus: "contradicted",
                supportingSourceIds: ["src-999"],
                evidenceStrength: "none",
                explanation: "No source supports 5,000 enterprise customers; fabricated citation.",
              },
              {
                claimId: "claim-3",
                verificationStatus: "partially_verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "moderate",
                explanation: "REST webhooks are supported in docs, but enterprise SSO is not confirmed.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "moderate",
                explanation: "Reasonable inference supported by mid-market positioning.",
              },
              {
                claimId: "claim-5",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Public docs URL retrieved.",
              },
              {
                // AI tries to mark a claim with no citations as verified -> must be downgraded!
                claimId: "claim-6",
                verificationStatus: "verified",
                supportingSourceIds: [],
                evidenceStrength: "strong",
                explanation: "Model attempted to verify without sources.",
              },
              {
                claimId: "claim-7",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "moderate",
                explanation: "Aligned with mid-market cloud focus.",
              },
              {
                claimId: "claim-8",
                verificationStatus: "unverified",
                supportingSourceIds: [],
                evidenceStrength: "none",
                explanation: "No CRM connector evidence retrieved.",
              },
              {
                claimId: "claim-9",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "moderate",
                explanation: "RBAC capability is documented.",
              },
            ],
            limitations: ["Private financial metrics are unavailable."],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      {
        analysis: makeSampleAnalysis(),
        sources: makeSampleSources(),
        evidence: makeSampleEvidence(),
      },
      { geminiClient: mockGemini }
    );

    const byId = new Map(result.claims.map((c) => [c.id, c]));

    // Supported claim
    expect(byId.get("claim-1")?.verificationStatus).toBe("verified");
    expect(byId.get("claim-1")?.citationIds).toEqual(["src-1"]);

    // Contradicted + fabricated citation rejected
    expect(byId.get("claim-2")?.verificationStatus).toBe("contradicted");
    expect(byId.get("claim-2")?.citationIds).toEqual([]);
    expect(byId.get("claim-2")?.rejectedCitationIds).toEqual(["src-999"]);

    // Partially verified
    expect(byId.get("claim-3")?.verificationStatus).toBe("partially_verified");

    // Claim with missing citations downgraded from verified -> unverified
    expect(byId.get("claim-6")?.verificationStatus).toBe("unverified");
    expect(byId.get("claim-6")?.evidenceStrength).toBe("none");

    // Unsupported claim preserved in unverifiedClaims
    expect(byId.get("claim-8")?.verificationStatus).toBe("unverified");
    expect(result.unverifiedClaims.some((u) => u.id === "claim-6")).toBe(true);
    expect(result.unverifiedClaims.some((u) => u.id === "claim-8")).toBe(true);
    expect(result.unverifiedClaims.some((u) => u.id === "claim-2")).toBe(true);

    // Inferences and recommendations are excluded from factual verifiedCount
    expect(byId.get("claim-4")?.verificationStatus).toBe("partially_verified");
    expect(result.summary.verifiedCount).toBe(2);
    expect(result.summary.partiallyVerifiedCount).toBe(1);
    expect(result.summary.contradictedCount).toBe(1);
    expect(result.summary.unverifiedCount).toBe(1);
  });

  it("throws VerificationAgentError when Gemini verification fails", async () => {
    const failingGemini: GeminiClientLike = {
      models: {
        generateContent: async () => {
          throw new Error("Gemini 503 Unavailable");
        },
      },
    };

    await expect(
      verifyBusinessClaims(
        {
          analysis: makeSampleAnalysis(),
          sources: makeSampleSources(),
          evidence: makeSampleEvidence(),
        },
        { geminiClient: failingGemini }
      )
    ).rejects.toThrow(VerificationAgentError);
  });
});

describe("Phase 5: Full orchestrator integration", () => {
  it("runs planner -> researcher -> evidence normalization -> analyst -> verifier", async () => {
    let callCount = 0;
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => {
          callCount += 1;
          if (callCount === 1) {
            return {
              text: JSON.stringify({
                normalizedCompanyName: "Acme",
                queries: [
                  {
                    query: "Acme overview",
                    category: "overview",
                    rationale: "Overview",
                  },
                  {
                    query: "Acme products",
                    category: "products",
                    rationale: "Products",
                  },
                  {
                    query: "Acme customers",
                    category: "customers",
                    rationale: "Customers",
                  },
                ],
              }),
            };
          }
          if (callCount === 2) {
            return { text: JSON.stringify(makeSampleAnalysis()) };
          }
          return {
            text: JSON.stringify({
              assessments: [
                {
                  claimId: "claim-1",
                  verificationStatus: "verified",
                  supportingSourceIds: ["src-1"],
                  evidenceStrength: "strong",
                  explanation: "Verified from Acme site.",
                },
              ],
              limitations: ["Some metrics unverified."],
            }),
          };
        },
      },
    };

    const mockTavily: TavilyClientLike = {
      search: async (query) => ({
        query,
        results: [
          {
            title: "Acme Official Site",
            url: "https://acme.example.com",
            content: "Acme provides cloud workflow automation for mid-market teams.",
            score: 0.95,
          },
        ],
      }),
    };

    const result = await runResearchOrchestration(
      { companyName: "Acme" },
      { geminiClient: mockGemini, tavilyClient: mockTavily }
    );

    expect(result.progress.map((p) => p.stage)).toEqual([
      "planning",
      "searching",
      "collecting_evidence",
      "analyzing",
      "verifying",
      "completed",
    ]);
    expect(result.verification.claims.length).toBeGreaterThan(0);
    expect(result.verification.unverifiedClaims.length).toBeGreaterThan(0);
  });
});
