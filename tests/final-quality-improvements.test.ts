import { describe, expect, it } from "vitest";
import { analyzeBusinessEvidence } from "@/agents/business-analyst";
import {
  formatReportAsMarkdown,
  generateBusinessReport,
} from "@/agents/report-generator";
import {
  detectCompositeFactualClaim,
  verifyBusinessClaims,
} from "@/agents/verification-agent";
import {
  executeWebResearch,
  normalizeSourceUrl,
} from "@/agents/web-researcher";
import type { GeminiClientLike } from "@/lib/gemini";
import type { TavilyClientLike } from "@/lib/tavily";
import type {
  BusinessAnalysisResult,
  OrchestrationResult,
  ResearchEvidence,
  SourceReference,
} from "@/types/research";

function makeSources(): SourceReference[] {
  return [
    {
      id: "src-1",
      citationNumber: 1,
      title: "Linear Docs",
      url: "https://linear.app/docs/security",
      domain: "linear.app",
      sourceTier: "primary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-2",
      citationNumber: 2,
      title: "PitchBook",
      url: "https://tour.pitchbook.com/answers/linear-company-profile",
      domain: "tour.pitchbook.com",
      sourceTier: "reputable_secondary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-3",
      citationNumber: 3,
      title: "Analook",
      url: "https://www.analook.com/reports/linear.html",
      domain: "analook.com",
      sourceTier: "weak_secondary",
      retrievedAt: "2026-12-01T12:00:00.000Z",
    },
    {
      id: "src-4",
      citationNumber: 4,
      title: "Marketing Spotlight",
      url: "https://milkandcookies.studio/linear",
      domain: "milkandcookies.studio",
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
      url: "https://linear.app/docs/security",
      title: "Linear Docs",
      domain: "linear.app",
      snippet: "Linear security documentation.",
      category: "overview",
      query: "Linear",
      sourceTier: "primary",
    },
  ];
}

function makeOnlineAnalysis(statement: string): BusinessAnalysisResult {
  return {
    companyName: "Linear",
    overview: {
      summary: "Linear builds software planning tools.",
      findings: [
        {
          statement: "Linear operates linear.app.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    productsAndServices: {
      summary: "Issue tracking.",
      findings: [
        {
          statement: "Linear provides issue tracking.",
          classification: "fact",
          citationIds: ["src-1"],
        },
      ],
    },
    targetCustomers: {
      summary: "Engineering teams.",
      findings: [
        {
          statement: "Linear serves engineering teams.",
          classification: "fact",
          citationIds: ["src-2"],
        },
      ],
    },
    onlinePresence: {
      websiteStatus: "Active at linear.app",
      channels: ["Website", "X", "YouTube"],
      findings: [
        {
          statement,
          classification: "fact",
          citationIds: ["src-3", "src-4"],
        },
      ],
    },
    competitors: {
      summary: "Jira.",
      findings: [
        {
          statement: "Linear competes with Jira.",
          classification: "fact",
          citationIds: ["src-2"],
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
        nextStep: "Publish security guide.",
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

describe("Final Report Quality Improvements", () => {
  it("1a. detects multi-platform social claims and catches per-platform YouTube contradiction", async () => {
    const stmt =
      "Linear maintains documented profiles on X, LinkedIn, YouTube, and GitHub.";
    const detected = detectCompositeFactualClaim(stmt);
    expect(detected.isComposite).toBe(true);
    expect(detected.expectedAssertions).toEqual([
      "X/Twitter presence",
      "LinkedIn presence",
      "YouTube presence",
      "GitHub presence",
    ]);

    const analysis = makeOnlineAnalysis(stmt);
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
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-3",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Confirmed.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "partially_verified",
                supportingSourceIds: ["src-3", "src-4"],
                evidenceStrength: "moderate",
                explanation: "YouTube is contradicted by Analook stating absence of YouTube.",
                assertionAssessments: [
                  {
                    assertion: "X profile exists",
                    status: "verified",
                    supportingSourceIds: ["src-4"],
                  },
                  {
                    assertion: "LinkedIn profile exists",
                    status: "verified",
                    supportingSourceIds: ["src-4"],
                  },
                  {
                    assertion: "YouTube profile exists",
                    status: "contradicted",
                    supportingSourceIds: ["src-3", "src-4"],
                  },
                  {
                    assertion: "GitHub profile exists",
                    status: "verified",
                    supportingSourceIds: ["src-3"],
                  },
                ],
              },
              {
                claimId: "claim-5",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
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
      { analysis, sources: makeSources(), evidence: makeEvidence() },
      { geminiClient: mockGemini }
    );
    const claim4 = result.claims.find((c) => c.id === "claim-4");
    expect(claim4?.verificationStatus).toBe("contradicted");
    expect(claim4?.assertionDetails?.map((a) => a.status)).toEqual([
      "partially_verified",
      "partially_verified",
      "contradicted",
      "partially_verified",
    ]);
    expect(result.summary.contradictedCount).toBe(1);
  });

  it("1b. downgrades bundled social-platform assessment when model omits per-platform breakdown", async () => {
    const stmt =
      "Linear maintains profiles on X, LinkedIn, YouTube, and GitHub.";
    const analysis = makeOnlineAnalysis(stmt);

    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-2"],
                evidenceStrength: "strong",
                explanation: "Bundled all platforms.",
                assertionAssessments: [
                  {
                    assertion: "Profiles on X, LinkedIn, YouTube, and GitHub",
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
    const claim4 = result.claims.find((c) => c.id === "claim-4");
    expect(claim4?.verificationStatus).toBe("partially_verified");
    expect(claim4?.verificationNotes).toContain("incomplete assertion coverage");
  });

  it("2. strips UI-state/tracking params (collapsible, utm_*) while preserving meaningful content params", async () => {
    expect(
      normalizeSourceUrl(
        "https://linear.app/docs/security?collapsible=sstitest%7B%7B7%2A7%7D%7D"
      )
    ).toBe("https://linear.app/docs/security");
    expect(
      normalizeSourceUrl("https://example.com/article?id=42&utm_source=x")
    ).toBe("https://example.com/article?id=42");

    const mockTavily: TavilyClientLike = {
      search: async (query) => ({
        query,
        results: [
          {
            title: "Security – Linear Docs",
            url: "https://linear.app/docs/security?collapsible=sstitest%7B%7B7%2A7%7D%7D",
            content: "Linear complies with SOC 2 Type II.",
          },
          {
            title: "Security – Linear Docs",
            url: "https://linear.app/docs/security?collapsible=8d0cc647a80f",
            content: "Linear complies with ISO 27001.",
          },
          {
            title: "Release Notes Page 2",
            url: "https://example.com/releases?page=2",
            content: "Page 2 releases.",
          },
        ],
      }),
    };

    const res = await executeWebResearch(
      {
        companyName: "Linear",
        normalizedCompanyName: "Linear",
        officialDomain: "linear.app",
        queries: [
          {
            id: "q-1",
            query: "site:linear.app security",
            category: "overview",
            rationale: "Security",
          },
        ],
      },
      { tavilyClient: mockTavily }
    );

    expect(res.sources).toHaveLength(2);
    expect(res.sources[0].url).toBe("https://linear.app/docs/security");
    expect(res.sources[1].url).toBe("https://example.com/releases?page=2");
  });

  it("3. exposes source tiers to Business Analyst to prioritize primary and reputable_secondary sources", async () => {
    let capturedPrompt = "";
    const mockGemini: GeminiClientLike = {
      models: {
        generateContent: async ({ contents }) => {
          capturedPrompt = contents;
          return {
            text: JSON.stringify({
              overview: {
                summary: "Linear builds software planning tools.",
                findings: [
                  {
                    statement: "Linear was founded in 2019.",
                    classification: "fact",
                    citationIds: ["src-2"],
                  },
                ],
              },
              productsAndServices: {
                summary: "Issue tracking.",
                findings: [
                  {
                    statement: "Linear offers Free and Paid plans.",
                    classification: "fact",
                    citationIds: ["src-1"],
                  },
                ],
              },
              targetCustomers: {
                summary: "Software teams.",
                findings: [
                  {
                    statement: "Targets engineering teams.",
                    classification: "inference",
                    citationIds: ["src-2"],
                  },
                ],
              },
              onlinePresence: {
                websiteStatus: "Active",
                channels: ["Website"],
                findings: [
                  {
                    statement: "Operates linear.app.",
                    classification: "fact",
                    citationIds: ["src-1"],
                  },
                ],
              },
              competitors: {
                summary: "Competes with Atlassian Jira.",
                findings: [
                  {
                    statement: "Competes with Jira.",
                    classification: "fact",
                    citationIds: ["src-2"],
                  },
                ],
              },
              growthOpportunities: [
                {
                  title: "Opp 1",
                  summary: "Expand enterprise security.",
                  rationale: "Enterprise demand.",
                  expectedImpact: "Hypothesis: higher ACV.",
                  nextStep: "Publish security page.",
                  evidenceCitationIds: ["src-1"],
                },
                {
                  title: "Opp 2",
                  summary: "Expand AI credits.",
                  rationale: "AI adoption.",
                  expectedImpact: "Hypothesis: higher ARPA.",
                  nextStep: "Publish SDK.",
                  evidenceCitationIds: ["src-1"],
                },
                {
                  title: "Opp 3",
                  summary: "Expand startup onboarding.",
                  rationale: "Bottom-up growth.",
                  expectedImpact: "Hypothesis: more signups.",
                  nextStep: "Launch templates.",
                  evidenceCitationIds: ["src-2"],
                },
              ],
              evidenceGaps: [],
            }),
          };
        },
      },
    };

    await analyzeBusinessEvidence(
      {
        input: { companyName: "Linear" },
        sources: makeSources(),
        evidence: makeEvidence(),
      },
      { geminiClient: mockGemini }
    );

    expect(capturedPrompt).toContain("src-2 [tier=reputable_secondary]");
    expect(capturedPrompt).toContain("src-1 [tier=primary]");
  });

  it("4. attaches citation IDs or unverified status to onlinePresence.channelDetails", () => {
    const sources = makeSources();
    const orchestration: OrchestrationResult = {
      input: { companyName: "Linear", websiteUrl: "https://linear.app" },
      plan: {
        companyName: "Linear",
        normalizedCompanyName: "Linear",
        officialDomain: "linear.app",
        queries: [],
      },
      research: {
        sources,
        evidence: makeEvidence(),
        failedQueries: [],
      },
      analysis: makeOnlineAnalysis("Linear maintains X profile."),
      verification: {
        claims: [
          {
            id: "claim-1",
            section: "online_presence",
            statement: "Linear operates website linear.app and active X profile.",
            classification: "fact",
            verificationStatus: "partially_verified",
            citationIds: ["src-1", "src-4"],
            verificationNotes: "Supported.",
            evidenceStrength: "moderate",
          },
        ],
        summary: {
          verifiedCount: 0,
          partiallyVerifiedCount: 1,
          contradictedCount: 0,
          unverifiedCount: 0,
        },
        unverifiedClaims: [],
        limitations: [],
      },
      progress: [],
    };

    // Add TikTok as an uncited channel
    orchestration.analysis.onlinePresence.channels = ["Website", "X", "TikTok"];
    const report = generateBusinessReport(orchestration);
    const md = formatReportAsMarkdown(report);

    expect(report.onlinePresence.channelDetails).toEqual([
      {
        name: "Website",
        citationIds: ["src-1", "src-4"],
        verificationStatus: "partially_verified",
      },
      {
        name: "X",
        citationIds: ["src-1", "src-4"],
        verificationStatus: "partially_verified",
      },
      {
        name: "TikTok",
        citationIds: [],
        verificationStatus: "unverified",
      },
    ]);
    expect(md).toContain("Website [1] [4], X [1] [4], TikTok (unverified)");
  });
});
