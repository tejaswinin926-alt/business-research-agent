import { describe, expect, it } from "vitest";
import { planCompanyResearch } from "@/agents/research-planner";
import {
  WebResearchError,
  executeWebResearch,
  normalizeSourceUrl,
} from "@/agents/web-researcher";
import { analyzeBusinessEvidence } from "@/agents/business-analyst";
import {
  OrchestrationError,
  runResearchOrchestration,
} from "@/lib/orchestrator";
import type { GeminiClientLike } from "@/lib/gemini";
import type { TavilyClientLike } from "@/lib/tavily";
import type { ResearchProgressEvent } from "@/types/research";

function createMockPlannerAndAnalystGemini(): GeminiClientLike {
  let callCount = 0;
  return {
    models: {
      generateContent: async () => {
        callCount += 1;
        if (callCount === 1) {
          return {
            text: JSON.stringify({
              normalizedCompanyName: "Linear",
              queries: [
                {
                  query: "Linear company overview",
                  category: "overview",
                  rationale: "Understand core business and background.",
                },
                {
                  query: "Linear   company overview",
                  category: "overview",
                  rationale: "Duplicate query to test deduplication.",
                },
                {
                  query: "Linear products pricing",
                  category: "products",
                  rationale: "Identify main offerings.",
                },
                {
                  query: "Linear target customers",
                  category: "customers",
                  rationale: "Identify buyer segments.",
                },
              ],
            }),
          };
        }

        if (callCount === 2) {
          return {
            text: JSON.stringify({
            overview: {
              summary: "Linear builds software planning and issue-tracking tools.",
              findings: [
                {
                  statement: "Linear provides issue tracking for software teams.",
                  classification: "fact",
                  citationIds: ["src-1", "src-999"],
                },
              ],
            },
            productsAndServices: {
              summary: "Core offerings include issue tracking and roadmaps.",
              findings: [
                {
                  statement: "Linear offers project roadmaps and cycle planning.",
                  classification: "fact",
                  citationIds: ["src-1"],
                },
              ],
            },
            targetCustomers: {
              summary: "Software engineering and product organizations.",
              findings: [
                {
                  statement: "Primarily serves modern software product teams.",
                  classification: "inference",
                  citationIds: ["src-1"],
                },
              ],
            },
            onlinePresence: {
              websiteStatus: "Active official site at linear.app",
              channels: ["Website", "X/Twitter", "Changelog"],
              findings: [
                {
                  statement: "Maintains an active public product changelog.",
                  classification: "fact",
                  citationIds: ["src-2"],
                },
              ],
            },
            competitors: {
              summary: "Competes with Jira and Shortcut in software planning.",
              findings: [
                {
                  statement: "Operates in the issue-tracking category alongside Jira.",
                  classification: "inference",
                  citationIds: ["src-2"],
                },
              ],
            },
            growthOpportunities: [
              {
                title: "Enterprise Governance Tooling",
                summary: "Expand compliance and audit controls for large orgs.",
                rationale: "Supports upmarket adoption.",
                expectedImpact: "Increases enterprise deal readiness.",
                nextStep: "Publish enterprise security whitepaper.",
                evidenceCitationIds: ["src-1", "src-fake"],
              },
              {
                title: "Cross-Functional Workflow Templates",
                summary: "Add templates for design and operations teams.",
                rationale: "Broadens seat expansion beyond engineering.",
                expectedImpact: "Higher multi-team adoption.",
                nextStep: "Launch curated workflow gallery.",
                evidenceCitationIds: ["src-2"],
              },
              {
                title: "Ecosystem Integrations",
                summary: "Deepen integrations with CI/CD and incident tools.",
                rationale: "Embeds Linear in daily engineering workflows.",
                expectedImpact: "Improves retention.",
                nextStep: "Prioritize top requested integration partners.",
                evidenceCitationIds: ["src-1"],
              },
            ],
            evidenceGaps: ["Private revenue and headcount figures are not disclosed."],
          }),
          };
        }

        return {
          text: JSON.stringify({
            assessments: [
              {
                claimId: "claim-1",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Supported by official Linear site.",
              },
            ],
            limitations: [],
          }),
        };
      },
    },
  };
}

describe("Phase 4: Research Planner", () => {
  it("generates and deduplicates search queries", async () => {
    const plan = await planCompanyResearch(
      { companyName: "Linear" },
      { geminiClient: createMockPlannerAndAnalystGemini() }
    );

    expect(plan.normalizedCompanyName).toBe("Linear");
    // 4 returned, 1 duplicate removed => 3 unique queries
    expect(plan.queries).toHaveLength(3);
    expect(plan.queries.map((q) => q.id)).toEqual(["q-1", "q-2", "q-3"]);
  });
});

describe("Phase 4: Web Researcher", () => {
  it("normalizes URLs and deduplicates sources across queries", async () => {
    expect(normalizeSourceUrl("https://linear.app/?utm_source=test#top")).toBe(
      "https://linear.app/"
    );

    const mockTavily: TavilyClientLike = {
      search: async (query) => {
        if (query.includes("overview")) {
          return {
            query,
            results: [
              {
                title: "Linear Official",
                url: "https://linear.app/?utm_source=search",
                content: "Linear is a modern issue tracking tool.",
                score: 0.95,
              },
            ],
          };
        }
        return {
          query,
          results: [
            {
              title: "Linear Official",
              url: "https://linear.app/",
              content: "Linear is a modern issue tracking tool.",
              score: 0.92,
            },
            {
              title: "Linear Changelog",
              url: "https://linear.app/changelog",
              content: "Weekly product updates and release notes.",
              score: 0.88,
            },
          ],
        };
      },
    };

    const result = await executeWebResearch(
      {
        companyName: "Linear",
        normalizedCompanyName: "Linear",
        queries: [
          {
            id: "q-1",
            query: "Linear overview",
            category: "overview",
            rationale: "Overview",
          },
          {
            id: "q-2",
            query: "Linear products",
            category: "products",
            rationale: "Products",
          },
        ],
      },
      { tavilyClient: mockTavily }
    );

    expect(result.sources).toHaveLength(2);
    expect(result.evidence).toHaveLength(2);
    expect(result.failedQueries).toHaveLength(0);
  });

  it("throws WebResearchError when all queries fail", async () => {
    const failingTavily: TavilyClientLike = {
      search: async () => {
        throw new Error("Rate limit exceeded");
      },
    };

    await expect(
      executeWebResearch(
        {
          companyName: "Linear",
          normalizedCompanyName: "Linear",
          queries: [
            {
              id: "q-1",
              query: "Linear overview",
              category: "overview",
              rationale: "Overview",
            },
          ],
        },
        { tavilyClient: failingTavily }
      )
    ).rejects.toThrow(WebResearchError);
  });
});

describe("Phase 4: Business Analyst", () => {
  it("returns explicit insufficient-evidence structure when evidence is empty", async () => {
    const analysis = await analyzeBusinessEvidence({
      input: { companyName: "UnknownCo" },
      sources: [],
      evidence: [],
    });

    expect(analysis.growthOpportunities).toHaveLength(3);
    expect(analysis.evidenceGaps[0]).toContain("No public search results");
  });

  it("filters hallucinated citation IDs and enforces 3 growth opportunities", async () => {
    const gemini = createMockPlannerAndAnalystGemini();
    // Advance past planner call
    await planCompanyResearch({ companyName: "Linear" }, { geminiClient: gemini });

    const analysis = await analyzeBusinessEvidence(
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
          {
            id: "src-2",
            citationNumber: 2,
            title: "Linear Changelog",
            url: "https://linear.app/changelog",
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
            snippet: "Linear provides issue tracking for software teams.",
            category: "overview",
            query: "Linear",
          },
        ],
      },
      { geminiClient: gemini }
    );

    expect(analysis.overview.findings[0].citationIds).toEqual(["src-1"]);
    expect(analysis.growthOpportunities).toHaveLength(3);
    expect(analysis.growthOpportunities[0].evidenceCitationIds).toEqual([
      "src-1",
    ]);
  });
});

describe("Phase 4: Orchestrator", () => {
  it("runs sequential stages and emits ordered progress events", async () => {
    const events: ResearchProgressEvent[] = [];
    const mockTavily: TavilyClientLike = {
      search: async (query) => ({
        query,
        results: [
          {
            title: "Linear",
            url: "https://linear.app",
            content: "Linear builds issue tracking software.",
            score: 0.9,
          },
          {
            title: "Linear Changelog",
            url: "https://linear.app/changelog",
            content: "Public changelog for Linear releases.",
            score: 0.85,
          },
        ],
      }),
    };

    const result = await runResearchOrchestration(
      { companyName: "Linear" },
      {
        geminiClient: createMockPlannerAndAnalystGemini(),
        tavilyClient: mockTavily,
        onProgress: (event) => events.push(event),
      }
    );

    expect(events.map((e) => e.stage)).toEqual([
      "planning",
      "searching",
      "collecting_evidence",
      "analyzing",
      "verifying",
      "completed",
    ]);
    expect(result.analysis.growthOpportunities).toHaveLength(3);
    expect(result.research.sources).toHaveLength(2);
  });

  it("stops and throws OrchestrationError when a stage fails", async () => {
    const failingGemini: GeminiClientLike = {
      models: {
        generateContent: async () => {
          throw new Error("API key invalid");
        },
      },
    };

    await expect(
      runResearchOrchestration(
        { companyName: "Linear" },
        { geminiClient: failingGemini }
      )
    ).rejects.toThrow(OrchestrationError);
  });
});
