import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatReportAsMarkdown,
  generateBusinessReport,
} from "@/agents/report-generator";
import { GET, POST } from "@/app/api/research/route";
import * as orchestrator from "@/lib/orchestrator";
import type { OrchestrationResult } from "@/types/research";

function makeOrchestrationResult(): OrchestrationResult {
  return {
    input: {
      companyName: "Acme Corp",
      websiteUrl: "https://acme.example.com",
      industryHint: "SaaS",
    },
    plan: {
      companyName: "Acme Corp",
      normalizedCompanyName: "Acme Corp",
      queries: [
        {
          id: "q-1",
          query: "Acme Corp overview",
          category: "overview",
          rationale: "Overview",
        },
      ],
    },
    research: {
      sources: [
        {
          id: "src-1",
          citationNumber: 1,
          title: "Acme Official",
          url: "https://acme.example.com",
          domain: "acme.example.com",
        },
      ],
      evidence: [
        {
          id: "ev-1",
          sourceId: "src-1",
          citationNumber: 1,
          url: "https://acme.example.com",
          title: "Acme Official",
          domain: "acme.example.com",
          snippet: "Acme Corp provides workflow automation.",
          category: "overview",
          query: "Acme Corp overview",
        },
      ],
      failedQueries: [],
    },
    analysis: {
      companyName: "Acme Corp",
      overview: {
        summary: "Acme Corp provides workflow automation.",
        findings: [],
      },
      productsAndServices: {
        summary: "Cloud automation platform.",
        findings: [],
      },
      targetCustomers: {
        summary: "Mid-market operations teams.",
        findings: [],
      },
      onlinePresence: {
        websiteStatus: "Active official site",
        channels: ["Website", "Docs"],
        findings: [],
      },
      competitors: {
        summary: "Competes in workflow automation.",
        findings: [],
      },
      growthOpportunities: [
        {
          id: "opp-1",
          title: "Workflow Templates",
          summary: "Publish starter templates.",
          rationale: "Speeds up onboarding.",
          expectedImpact: "Higher activation.",
          nextStep: "Create template gallery.",
          classification: "recommendation",
          evidenceCitationIds: ["src-1", "src-fabricated"],
        },
        {
          id: "opp-2",
          title: "API Ecosystem",
          summary: "Expand webhook integrations.",
          rationale: "Improves stickiness.",
          expectedImpact: "Better retention.",
          nextStep: "Release SDK.",
          classification: "recommendation",
          evidenceCitationIds: ["src-1"],
        },
        {
          id: "opp-3",
          title: "Enterprise Security",
          summary: "Publish compliance docs.",
          rationale: "Supports larger buyers.",
          expectedImpact: "Faster procurement.",
          nextStep: "Add trust center page.",
          classification: "recommendation",
          evidenceCitationIds: ["src-1"],
        },
      ],
      evidenceGaps: ["Private revenue is undisclosed."],
    },
    verification: {
      claims: [
        {
          id: "claim-1",
          section: "overview",
          statement: "Acme Corp provides workflow automation.",
          classification: "fact",
          verificationStatus: "verified",
          citationIds: ["src-1"],
          verificationNotes: "Supported by official site.",
          evidenceStrength: "strong",
        },
        {
          id: "claim-2",
          section: "products",
          statement: "Acme offers an AI copilot add-on.",
          classification: "fact",
          verificationStatus: "partially_verified",
          citationIds: ["src-1"],
          verificationNotes: "Mentioned briefly without pricing details.",
          evidenceStrength: "weak",
        },
        {
          id: "claim-3",
          section: "customers",
          statement: "Acme serves 10,000 Fortune 500 firms.",
          classification: "fact",
          verificationStatus: "contradicted",
          citationIds: [],
          verificationNotes: "Conflicts with mid-market focus.",
          evidenceStrength: "none",
        },
        {
          id: "claim-4",
          section: "online_presence",
          statement: "Acme has a verified LinkedIn following of 50k.",
          classification: "fact",
          verificationStatus: "unverified",
          citationIds: [],
          verificationNotes: "No retrieved source confirms follower count.",
          evidenceStrength: "none",
        },
      ],
      summary: {
        verifiedCount: 1,
        partiallyVerifiedCount: 1,
        contradictedCount: 1,
        unverifiedCount: 1,
      },
      unverifiedClaims: [
        {
          id: "claim-2",
          section: "products",
          statement: "Acme offers an AI copilot add-on.",
          status: "partially_verified",
          reason: "Mentioned briefly without pricing details.",
        },
        {
          id: "claim-3",
          section: "customers",
          statement: "Acme serves 10,000 Fortune 500 firms.",
          status: "contradicted",
          reason: "Conflicts with mid-market focus.",
        },
        {
          id: "claim-4",
          section: "online_presence",
          statement: "Acme has a verified LinkedIn following of 50k.",
          status: "unverified",
          reason: "No retrieved source confirms follower count.",
        },
      ],
      limitations: ["Private revenue is undisclosed."],
    },
    progress: [],
  };
}

describe("Phase 6: Report Generator", () => {
  it("generates structured report with 3 opportunities and verified statuses", () => {
    const report = generateBusinessReport(makeOrchestrationResult());

    expect(report.companyName).toBe("Acme Corp");
    expect(report.growthOpportunities).toHaveLength(3);
    expect(report.growthOpportunities[0].evidenceCitationIds).toEqual(["src-1"]);
    expect(report.overview.keyFacts[0].verificationStatus).toBe("verified");
    expect(report.productsAndServices.offerings[0].verificationStatus).toBe(
      "partially_verified"
    );
    expect(report.targetCustomers.segments[0].verificationStatus).toBe(
      "contradicted"
    );
    expect(report.onlinePresence.findings[0].verificationStatus).toBe(
      "unverified"
    );
    expect(report.verificationAndLimitations.contradictedCount).toBe(1);
    expect(report.verificationAndLimitations.unverifiedClaims).toHaveLength(3);

    const markdown = formatReportAsMarkdown(report);
    expect(markdown).toContain("# Business Research Brief: Acme Corp");
    expect(markdown).toContain("## F. Three Actionable Growth Opportunities");
    expect(markdown).toContain("[CONTRADICTED]");
    expect(markdown).toContain("[1] Acme Official (acme.example.com)");
  });
});

describe("Phase 6: /api/research endpoint", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalTavilyKey = process.env.TAVILY_API_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.GEMINI_API_KEY = originalGeminiKey;
    process.env.TAVILY_API_KEY = originalTavilyKey;
  });

  it("GET /api/research returns health status", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ok");
    expect(json.endpoint).toBe("/api/research");
  });

  it("returns 503 when server API credentials are missing", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.TAVILY_API_KEY;

    const req = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyName: "Stripe" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe("MISSING_CREDENTIALS");
  });

  it("returns 400 on invalid JSON or invalid input", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key-12345";
    process.env.TAVILY_API_KEY = "test-tavily-key-12345";

    const badJsonReq = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    const badJsonRes = await POST(badJsonReq);
    expect(badJsonRes.status).toBe(400);

    const badInputReq = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyName: "A" }),
    });
    const badInputRes = await POST(badInputReq);
    expect(badInputRes.status).toBe(400);
    const badInputJson = await badInputRes.json();
    expect(badInputJson.code).toBe("VALIDATION_ERROR");
  });

  it("returns 200 with report and markdown when pipeline succeeds", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key-12345";
    process.env.TAVILY_API_KEY = "test-tavily-key-12345";

    const report = generateBusinessReport(makeOrchestrationResult());
    const markdown = formatReportAsMarkdown(report);

    vi.spyOn(
      orchestrator,
      "runBusinessResearchReportPipeline"
    ).mockResolvedValue({
      report,
      markdown,
      progress: [
        {
          stage: "completed",
          message: "Done",
          timestamp: new Date().toISOString(),
        },
      ],
    });

    const req = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: "Acme Corp",
        websiteUrl: "https://acme.example.com",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.report.companyName).toBe("Acme Corp");
    expect(json.report.growthOpportunities).toHaveLength(3);
    expect(json.markdown).toContain("# Business Research Brief: Acme Corp");
  });

  it("returns 502 when orchestration fails", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key-12345";
    process.env.TAVILY_API_KEY = "test-tavily-key-12345";

    vi.spyOn(
      orchestrator,
      "runBusinessResearchReportPipeline"
    ).mockRejectedValue(
      new orchestrator.OrchestrationError("searching", "Tavily unavailable")
    );

    const req = new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyName: "Acme Corp" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe("ORCHESTRATION_FAILED");
    expect(json.stage).toBe("searching");
  });
});
