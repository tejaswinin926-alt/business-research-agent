import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { saveReportToOutputs } from "@/agents/report-generator";
import { POST } from "@/app/api/research/route";
import { normalizeEvidenceCollection } from "@/lib/citations";
import {
  GeminiServiceError,
  generateStructuredJson,
  type GeminiClientLike,
} from "@/lib/gemini";
import { runBusinessResearchReportPipeline } from "@/lib/orchestrator";
import type { TavilyClientLike } from "@/lib/tavily";
import type { WebResearchResult } from "@/types/research";

function createCompanyFixtureMocks(company: {
  name: string;
  domain: string;
  industry: string;
  productSummary: string;
  customerSummary: string;
}) {
  let callCount = 0;

  const geminiClient: GeminiClientLike = {
    models: {
      generateContent: async () => {
        callCount += 1;
        if (callCount === 1) {
          return {
            text: JSON.stringify({
              normalizedCompanyName: company.name,
              queries: [
                {
                  query: `${company.name} company overview`,
                  category: "overview",
                  rationale: "Overview",
                },
                {
                  query: `${company.name} products and services`,
                  category: "products",
                  rationale: "Offerings",
                },
                {
                  query: `${company.name} target customers competitors`,
                  category: "customers",
                  rationale: "Customers and competitors",
                },
              ],
            }),
          };
        }

        if (callCount === 2) {
          return {
            text: JSON.stringify({
              overview: {
                summary: `${company.name} operates in the ${company.industry} sector.`,
                findings: [
                  {
                    statement: `${company.name} maintains an official web presence at ${company.domain}.`,
                    classification: "fact",
                    citationIds: ["src-1"],
                  },
                ],
              },
              productsAndServices: {
                summary: company.productSummary,
                findings: [
                  {
                    statement: company.productSummary,
                    classification: "fact",
                    citationIds: ["src-1"],
                  },
                ],
              },
              targetCustomers: {
                summary: company.customerSummary,
                findings: [
                  {
                    statement: company.customerSummary,
                    classification: "inference",
                    citationIds: ["src-1"],
                  },
                ],
              },
              onlinePresence: {
                websiteStatus: `Active site at ${company.domain}`,
                channels: ["Website", "Docs"],
                findings: [
                  {
                    statement: `${company.name} publishes public information on ${company.domain}.`,
                    classification: "fact",
                    citationIds: ["src-1"],
                  },
                ],
              },
              competitors: {
                summary: `Competes with established ${company.industry} providers.`,
                findings: [
                  {
                    statement: `${company.name} faces competition in ${company.industry}.`,
                    classification: "inference",
                    citationIds: ["src-1"],
                  },
                ],
              },
              growthOpportunities: [
                {
                  title: "Expand Self-Serve Onboarding",
                  summary: `Streamline digital onboarding for ${company.name}.`,
                  rationale: "Reduces friction for new buyers.",
                  expectedImpact: "Faster customer activation.",
                  nextStep: "Audit public signup and documentation flows.",
                  evidenceCitationIds: ["src-1"],
                },
                {
                  title: "Vertical-Specific Case Studies",
                  summary: `Publish targeted ${company.industry} case studies.`,
                  rationale: "Builds buyer trust with verifiable outcomes.",
                  expectedImpact: "Higher conversion in target segments.",
                  nextStep: "Document 3 customer workflows.",
                  evidenceCitationIds: ["src-1"],
                },
                {
                  title: "Partner Ecosystem Visibility",
                  summary: "Highlight integration and partner directories.",
                  rationale: "Improves discovery in adjacent channels.",
                  expectedImpact: "Broader qualified pipeline.",
                  nextStep: "Launch public partner directory page.",
                  evidenceCitationIds: ["src-1"],
                },
              ],
              evidenceGaps: ["Private revenue and headcount are undisclosed."],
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
                explanation: `Confirmed by ${company.domain}.`,
              },
              {
                claimId: "claim-2",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Product summary matches retrieved snippet.",
              },
              {
                claimId: "claim-3",
                verificationStatus: "partially_verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "moderate",
                explanation: "Customer segment inferred from product positioning.",
              },
              {
                claimId: "claim-4",
                verificationStatus: "verified",
                supportingSourceIds: ["src-1"],
                evidenceStrength: "strong",
                explanation: "Official domain retrieved.",
              },
              {
                claimId: "claim-5",
                verificationStatus: "unverified",
                supportingSourceIds: [],
                evidenceStrength: "none",
                explanation: "No direct competitor matrix retrieved.",
              },
            ],
            limitations: ["Private financials are not publicly verified."],
          }),
        };
      },
    },
  };

  const tavilyClient: TavilyClientLike = {
    search: async (query) => ({
      query,
      results: [
        {
          title: `${company.name} Official`,
          url: `https://${company.domain}`,
          content: `${company.productSummary} ${company.customerSummary}`,
          score: 0.94,
        },
      ],
    }),
  };

  return { geminiClient, tavilyClient };
}

describe("Phase 8: Multi-company end-to-end pipeline QA (mocked clients)", () => {
  const companies = [
    {
      name: "Stripe",
      domain: "stripe.com",
      industry: "Fintech",
      productSummary: "Stripe provides payment processing and billing APIs.",
      customerSummary: "Serves internet businesses from startups to enterprises.",
    },
    {
      name: "Linear",
      domain: "linear.app",
      industry: "Developer Tools",
      productSummary: "Linear builds issue tracking and product roadmaps.",
      customerSummary: "Targets software engineering and product teams.",
    },
    {
      name: "Patagonia",
      domain: "patagonia.com",
      industry: "Retail Apparel",
      productSummary: "Patagonia designs outdoor clothing and technical gear.",
      customerSummary: "Serves outdoor enthusiasts and sustainability-focused buyers.",
    },
  ];

  it.each(companies)(
    "generates a verified one-page brief for $name ($industry)",
    async (company) => {
      const { geminiClient, tavilyClient } = createCompanyFixtureMocks(company);
      const result = await runBusinessResearchReportPipeline(
        {
          companyName: company.name,
          websiteUrl: `https://${company.domain}`,
          industryHint: company.industry,
        },
        { geminiClient, tavilyClient }
      );

      expect(result.report.companyName).toBe(company.name);
      expect(result.report.growthOpportunities).toHaveLength(3);
      expect(result.report.citations).toHaveLength(1);
      expect(result.report.citations[0].url).toBe(`https://${company.domain}`);
      expect(result.report.verificationAndLimitations.verifiedCount).toBe(3);
      expect(
        result.report.verificationAndLimitations.unverifiedClaims.length
      ).toBeGreaterThanOrEqual(2);
      expect(result.markdown).toContain(`# Business Research Brief: ${company.name}`);
    }
  );
});

describe("Phase 8: Security, citation & timeout QA", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalTavilyKey = process.env.TAVILY_API_KEY;

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalGeminiKey;
    process.env.TAVILY_API_KEY = originalTavilyKey;
  });

  it("rejects non-http(s) URLs such as javascript: during evidence normalization", () => {
    const raw: WebResearchResult = {
      sources: [
        {
          id: "src-1",
          citationNumber: 1,
          title: "XSS Attempt",
          url: "javascript:alert(1)",
          domain: "unknown",
        },
        {
          id: "src-2",
          citationNumber: 2,
          title: "Valid Source",
          url: "https://stripe.com",
          domain: "stripe.com",
        },
      ],
      evidence: [
        {
          id: "ev-1",
          sourceId: "src-1",
          citationNumber: 1,
          url: "javascript:alert(1)",
          title: "XSS Attempt",
          domain: "unknown",
          snippet: "Malicious payload",
          category: "overview",
          query: "test",
        },
        {
          id: "ev-2",
          sourceId: "src-2",
          citationNumber: 2,
          url: "https://stripe.com",
          title: "Valid Source",
          domain: "stripe.com",
          snippet: "Stripe builds financial infrastructure.",
          category: "overview",
          query: "test",
        },
      ],
      failedQueries: [],
    };

    const normalized = normalizeEvidenceCollection(raw);
    expect(normalized.sources).toHaveLength(1);
    expect(normalized.sources[0].url).toBe("https://stripe.com");
    expect(normalized.evidence).toHaveLength(1);
  });

  it("returns 503 when either GEMINI_API_KEY or TAVILY_API_KEY is missing", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key-12345";
    delete process.env.TAVILY_API_KEY;

    const reqMissingTavily = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyName: "Stripe" }),
    });
    const res1 = await POST(reqMissingTavily);
    expect(res1.status).toBe(503);

    delete process.env.GEMINI_API_KEY;
    process.env.TAVILY_API_KEY = "test-tavily-key-12345";

    const reqMissingGemini = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyName: "Stripe" }),
    });
    const res2 = await POST(reqMissingGemini);
    expect(res2.status).toBe(503);
  });

  it("rejects invalid website URLs with 400", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key-12345";
    process.env.TAVILY_API_KEY = "test-tavily-key-12345";

    const req = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: "Stripe",
        websiteUrl: "ftp://stripe.com",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("throws GeminiServiceError on timeout", async () => {
    const slowClient: GeminiClientLike = {
      models: {
        generateContent: () =>
          new Promise((resolve) =>
            setTimeout(() => resolve({ text: '{"ok":true}' }), 200)
          ),
      },
    };

    await expect(
      generateStructuredJson({
        prompt: "Test",
        systemInstruction: "Test",
        schema: z.object({ ok: z.boolean() }),
        timeoutMs: 25,
        client: slowClient,
      })
    ).rejects.toThrow(GeminiServiceError);
  });

  it("sanitizes company slugs when saving reports to outputs/", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "bra-outputs-"));
    try {
      const { geminiClient, tavilyClient } = createCompanyFixtureMocks({
        name: "../../etc/passwd",
        domain: "example.com",
        industry: "Tech",
        productSummary: "Example product.",
        customerSummary: "Example customers.",
      });
      const result = await runBusinessResearchReportPipeline(
        { companyName: "../../etc/passwd" },
        { geminiClient, tavilyClient }
      );
      const savedRelative = await saveReportToOutputs(
        result.report,
        result.markdown,
        tmpDir
      );
      expect(savedRelative).not.toBeNull();
      expect(savedRelative).toMatch(/^outputs[\\/]/);
      expect(savedRelative).not.toContain("..");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
