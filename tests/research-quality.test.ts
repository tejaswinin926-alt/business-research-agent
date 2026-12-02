import { describe, expect, it } from "vitest";
import {
  formatReportAsMarkdown,
  generateBusinessReport,
} from "@/agents/report-generator";
import { planCompanyResearch } from "@/agents/research-planner";
import { verifyBusinessClaims } from "@/agents/verification-agent";
import { executeWebResearch } from "@/agents/web-researcher";
import { classifySourceTier } from "@/lib/citations";
import { runBusinessResearchReportPipeline } from "@/lib/orchestrator";
import type { GeminiClientLike } from "@/lib/gemini";
import type { TavilyClientLike } from "@/lib/tavily";
import type { BusinessAnalysisResult } from "@/types/research";

describe("Research Quality Phase 1: Source Quality & Official Discovery", () => {
  it("classifies primary, reputable_secondary, weak_secondary, and official UGC paths", () => {
    expect(classifySourceTier("https://linear.app/pricing", "linear.app")).toBe(
      "primary"
    );
    expect(
      classifySourceTier("https://docs.linear.app/api", "linear.app")
    ).toBe("primary");
    // Official-domain community/forum paths are not treated as primary documentation
    expect(
      classifySourceTier("https://linear.app/community/post-123", "linear.app")
    ).toBe("reputable_secondary");

    expect(
      classifySourceTier(
        "https://tour.pitchbook.com/answers/linear-company-profile",
        "linear.app"
      )
    ).toBe("reputable_secondary");
    expect(
      classifySourceTier("https://research.contrary.com/company/linear", "linear.app")
    ).toBe("reputable_secondary");

    expect(
      classifySourceTier("https://akta.pro/company-profiles/linear", "linear.app")
    ).toBe("weak_secondary");
    expect(
      classifySourceTier("https://costbench.com/tools/linear", "linear.app")
    ).toBe("weak_secondary");
  });

  it("injects site:<officialDomain> queries when websiteUrl is provided", async () => {
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            normalizedCompanyName: "Linear",
            queries: [
              {
                query: "Linear company overview",
                category: "overview",
                rationale: "Overview",
              },
              {
                query: "Linear pricing",
                category: "products",
                rationale: "Pricing",
              },
              {
                query: "Linear competitors",
                category: "growth",
                rationale: "Competitors",
              },
            ],
          }),
        }),
      },
    };

    const plan = await planCompanyResearch(
      { companyName: "Linear", websiteUrl: "https://linear.app" },
      { geminiClient: mockGemini }
    );

    expect(plan.officialDomain).toBe("linear.app");
    expect(plan.queries.some((q) => q.query.includes("site:linear.app"))).toBe(
      true
    );
  });

  it("records retrievedAt and sourceTier on collected sources and evidence", async () => {
    const mockTavily: TavilyClientLike = {
      search: async (query) => ({
        query,
        results: [
          {
            title: "Linear Pricing",
            url: "https://linear.app/pricing",
            content: "Free, Basic, Business, Enterprise plans.",
          },
          {
            title: "Akta Profile",
            url: "https://akta.pro/linear",
            content: "Linear company profile.",
          },
        ],
      }),
    };

    const result = await executeWebResearch(
      {
        companyName: "Linear",
        normalizedCompanyName: "Linear",
        officialDomain: "linear.app",
        queries: [
          {
            id: "q-1",
            query: "site:linear.app pricing",
            category: "products",
            rationale: "Official pricing",
          },
        ],
      },
      { tavilyClient: mockTavily }
    );

    expect(result.sources[0].sourceTier).toBe("primary");
    expect(result.sources[0].retrievedAt).toBeTruthy();
    expect(result.sources[1].sourceTier).toBe("weak_secondary");
    expect(result.evidence[0].sourceTier).toBe("primary");
    expect(result.evidence[0].retrievedAt).toBeTruthy();
  });
});

function makeMinimalAnalysis(): BusinessAnalysisResult {
  return {
    companyName: "Linear",
    overview: {
      summary: "Linear builds software planning tools.",
      findings: [
        {
          statement: "Linear Basic plan costs $10/user/month.",
          classification: "fact",
          citationIds: ["src-1"],
        },
        {
          statement: "Linear has over 100,000 followers on X.",
          classification: "fact",
          citationIds: ["src-2"],
        },
      ],
    },
    productsAndServices: {
      summary: "Issue tracking and roadmaps.",
      findings: [
        {
          statement: "Linear is preferred by fast-moving engineering teams.",
          classification: "inference",
          citationIds: ["src-1"],
        },
      ],
    },
    targetCustomers: {
      summary: "Software teams.",
      findings: [
        {
          statement: "Linear serves startups and enterprises.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    onlinePresence: {
      websiteStatus: "Active at linear.app",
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
          citationIds: ["src-1"],
        },
      ],
    },
    growthOpportunities: [
      {
        id: "opp-1",
        title: "Enterprise Security",
        summary: "Highlight SAML/SCIM controls.",
        rationale: "Enterprise buyers require SSO.",
        expectedImpact: "Hypothesis: may improve enterprise conversion.",
        nextStep: "Publish security documentation.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-2",
        title: "AI Integrations",
        summary: "Expand coding agent docs.",
        rationale: "Supports AI workflows.",
        expectedImpact: "Hypothesis: may deepen workflow adoption.",
        nextStep: "Publish agent SDK guide.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
      {
        id: "opp-3",
        title: "Startup Onboarding",
        summary: "Offer accelerator templates.",
        rationale: "Captures early-stage teams.",
        expectedImpact: "Hypothesis: may increase top-of-funnel signups.",
        nextStep: "Launch starter template pack.",
        classification: "recommendation",
        evidenceCitationIds: ["src-1"],
      },
    ],
    evidenceGaps: [],
  };
}

describe("Research Quality Phase 2: Verification Integrity", () => {
  it("downgrades weak-secondary-only facts and prevents inferences/recommendations from inflating verifiedCount", async () => {
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "contradicted",
                supportingSourceIds: ["src-1", "src-3"],
                evidenceStrength: "moderate",
                explanation: "Primary says $10/user/mo while third-party says $8/user/mo.",
              },
              {
                // Supported ONLY by weak_secondary src-2 -> must downgrade to partially_verified!
                claimId: "claim-2",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Mentioned in marketing blog.",
              },
              {
                // Inference marked verified by model -> must become partially_verified and excluded from factual verifiedCount!
                claimId: "claim-3",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Supported inference.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed on primary site.",
              },
              {
                claimId: "claim-5",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed on primary site.",
              },
              {
                claimId: "claim-6",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed on primary site.",
              },
              {
                claimId: "claim-7",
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
      {
        analysis: makeMinimalAnalysis(),
        sources: [
          {
            id: "src-1",
            citationNumber: 1,
            title: "Linear Official",
            url: "https://linear.app/pricing",
            domain: "linear.app",
            sourceTier: "primary",
            retrievedAt: "2026-12-01T10:00:00.000Z",
          },
          {
            id: "src-2",
            citationNumber: 2,
            title: "Marketing Blog",
            url: "https://analook.com/reports/linear.html",
            domain: "analook.com",
            sourceTier: "weak_secondary",
            retrievedAt: "2026-12-01T10:00:00.000Z",
          },
          {
            id: "src-3",
            citationNumber: 3,
            title: "SaaS Price Pulse",
            url: "https://saaspricepulse.com/tools/linear",
            domain: "saaspricepulse.com",
            sourceTier: "weak_secondary",
            retrievedAt: "2026-12-01T10:00:00.000Z",
          },
        ],
        evidence: [
          {
            id: "ev-1",
            sourceId: "src-1",
            citationNumber: 1,
            url: "https://linear.app/pricing",
            title: "Linear Official",
            domain: "linear.app",
            snippet: "Basic plan is $10/user/month.",
            category: "products",
            query: "site:linear.app pricing",
            sourceTier: "primary",
          },
          {
            id: "ev-2",
            sourceId: "src-2",
            citationNumber: 2,
            url: "https://analook.com/reports/linear.html",
            title: "Marketing Blog",
            domain: "analook.com",
            snippet: "Over 100,000 followers on X.",
            category: "online_presence",
            query: "Linear X",
            sourceTier: "weak_secondary",
          },
        ],
      },
      { geminiClient: mockGemini }
    );

    const byId = new Map(result.claims.map((c) => [c.id, c]));

    // Conflicting pricing claim preserved as contradicted
    expect(byId.get("claim-1")?.verificationStatus).toBe("contradicted");

    // Weak-secondary-only factual claim downgraded to partially_verified
    expect(byId.get("claim-2")?.verificationStatus).toBe("partially_verified");
    expect(byId.get("claim-2")?.evidenceStrength).toBe("weak");

    // Inference downgraded from verified -> partially_verified
    expect(byId.get("claim-3")?.verificationStatus).toBe("partially_verified");

    // Factual counts only: claim-4, claim-5, claim-6 verified (3), claim-2 partially_verified (1), claim-1 contradicted (1)
    expect(result.summary.verifiedCount).toBe(3);
    expect(result.summary.partiallyVerifiedCount).toBe(1);
    expect(result.summary.contradictedCount).toBe(1);
    expect(result.summary.unverifiedCount).toBe(0);
  });

  it("never marks missing-evidence or unsupported social claims as verified", async () => {
    const analysis = makeMinimalAnalysis();
    // Simulate unsupported social claim with zero citations
    analysis.onlinePresence.findings[0].citationIds = [];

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
                verificationStatus: "unverified",
                supportingSourceIds: [],
                evidenceStrength: "none",
                explanation: "No social follower evidence retrieved.",
              },
              {
                claimId: "claim-3",
                verificationStatus: "partially_verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "moderate",
                explanation: "Inference.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                // Model tries to verify claim-5 with no citations -> must downgrade!
                claimId: "claim-5",
                verificationStatus: "verified",
                supportingSourceIds: [],
                evidenceStrength: "strong",
                explanation: "Attempted without citations.",
              },
              {
                claimId: "claim-6",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
            ],
            limitations: [],
          }),
        }),
      },
    };

    const result = await verifyBusinessClaims(
      {
        analysis,
        sources: [
          {
            id: "src-1",
            citationNumber: 1,
            title: "Linear Official",
            url: "https://linear.app",
            domain: "linear.app",
            sourceTier: "primary",
            retrievedAt: "2026-12-01T10:00:00.000Z",
          },
        ],
        evidence: [
          {
            id: "ev-1",
            sourceId: "src-1",
            citationNumber: 1,
            url: "https://linear.app",
            title: "Linear Official",
            domain: "linear.app",
            snippet: "Linear builds software planning tools.",
            category: "overview",
            query: "Linear",
            sourceTier: "primary",
          },
        ],
      },
      { geminiClient: mockGemini }
    );

    const byId = new Map(result.claims.map((c) => [c.id, c]));
    expect(byId.get("claim-2")?.verificationStatus).toBe("unverified");
    expect(byId.get("claim-5")?.verificationStatus).toBe("unverified");
    expect(result.summary.unverifiedCount).toBe(2);
  });
});

describe("Research Quality Phases 3 & 4: Transparency & Report Quality", () => {
  it("separates cited vs uncited sources and preserves verification notes, tiers, dates, and excerpts", async () => {
    const analysis = makeMinimalAnalysis();
    let callCount = 0;
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => {
          callCount += 1;
          if (callCount === 1) {
            return {
              text: JSON.stringify({
                normalizedCompanyName: "Linear",
                queries: [
                  {
                    query: "site:linear.app pricing",
                    category: "products",
                    rationale: "Pricing",
                  },
                  {
                    query: "Linear overview",
                    category: "overview",
                    rationale: "Overview",
                  },
                  {
                    query: "Linear competitors",
                    category: "growth",
                    rationale: "Competitors",
                  },
                ],
              }),
            };
          }
          if (callCount === 2) {
            return { text: JSON.stringify(analysis) };
          }
          return {
            text: JSON.stringify({
              assessments: [
                {
                  claimId: "claim-1",
                  verificationStatus: "verified",
                  supportingSourceIds: ["src-1"],
                  evidenceStrength: "strong",
                  explanation: "Confirmed on linear.app/pricing.",
                },
                {
                  claimId: "claim-2",
                  verificationStatus: "unverified",
                  supportingSourceIds: [],
                  evidenceStrength: "none",
                  explanation: "No direct X follower evidence.",
                },
                {
                  claimId: "claim-3",
                  verificationStatus: "verified",
                  supportingSourceIds: ["src-1"],
                  evidenceStrength: "moderate",
                  explanation: "Inference from developer focus.",
                },
              ],
              limitations: ["Private ARR undisclosed."],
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
            title: "Linear Pricing",
            url: "https://linear.app/pricing",
            content: "Free, Basic $10/user/mo, Business $16/user/mo.",
            publishedDate: "2026-01-10",
          },
          {
            title: "Unused Aggregator",
            url: "https://unused-site.example.com/linear",
            content: "Extra aggregator snippet not cited.",
          },
        ],
      }),
    };

    const result = await runBusinessResearchReportPipeline(
      { companyName: "Linear", websiteUrl: "https://linear.app" },
      { geminiClient: mockGemini, tavilyClient: mockTavily }
    );

    // Cited source (src-1) vs uncited source (src-2) separated cleanly
    expect(result.report.citations).toHaveLength(1);
    expect(result.report.citations[0].sourceTier).toBe("primary");
    expect(result.report.additionalSources).toHaveLength(1);
    expect(result.report.evidenceExcerpts?.length).toBeGreaterThan(0);

    // Markdown includes verification notes, inference distinction, source tier, dates, and audit trail
    expect(result.markdown).toContain("[INFERENCE | GROUNDED INFERENCE]");
    expect(result.markdown).not.toContain("[INFERENCE | VERIFIED]");
    expect(result.markdown).toContain("Confirmed on linear.app/pricing.");
    expect(result.markdown).toContain("tier: primary, published: 2026-01-10");
    expect(result.markdown).toContain("### Additional Retrieved Sources (Not Directly Cited)");
    expect(result.markdown).toContain("### Audit Trail: Cited Evidence Excerpts");

    // Direct report generator check remains backward-compatible
    expect(generateBusinessReport).toBeTypeOf("function");
    expect(formatReportAsMarkdown).toBeTypeOf("function");
  });
});
