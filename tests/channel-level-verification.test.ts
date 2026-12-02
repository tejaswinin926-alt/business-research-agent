import { describe, expect, it } from "vitest";
import {
  formatReportAsMarkdown,
  generateBusinessReport,
} from "@/agents/report-generator";
import type {
  OrchestrationResult,
  SourceReference,
} from "@/types/research";

function makeSources(): SourceReference[] {
  return [
    {
      id: "src-9",
      citationNumber: 9,
      title: "Tavily Knowledge",
      url: "https://tavily.com/knowledge/company/linear",
      domain: "tavily.com",
      sourceTier: "weak_secondary",
    },
    {
      id: "src-23",
      citationNumber: 23,
      title: "Analook",
      url: "https://www.analook.com/reports/linear.html",
      domain: "analook.com",
      sourceTier: "weak_secondary",
    },
    {
      id: "src-1",
      citationNumber: 1,
      title: "Linear Official",
      url: "https://linear.app",
      domain: "linear.app",
      sourceTier: "primary",
    },
  ];
}

function makeOrchestration(
  channels: string[],
  onlineClaim: OrchestrationResult["verification"]["claims"][number]
): OrchestrationResult {
  const sources = makeSources();
  return {
    input: { companyName: "Linear", websiteUrl: "https://linear.app" },
    plan: {
      companyName: "Linear",
      normalizedCompanyName: "Linear",
      officialDomain: "linear.app",
      queries: [],
    },
    research: {
      sources,
      evidence: [],
      failedQueries: [],
    },
    analysis: {
      companyName: "Linear",
      overview: { summary: "Linear builds software planning tools.", findings: [] },
      productsAndServices: { summary: "Issue tracking.", findings: [] },
      targetCustomers: { summary: "Engineering teams.", findings: [] },
      onlinePresence: {
        websiteStatus: "Active at linear.app",
        channels,
        findings: [
          {
            statement: onlineClaim.statement,
            classification: "fact",
            citationIds: onlineClaim.citationIds,
          },
        ],
      },
      competitors: { summary: "Jira.", findings: [] },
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
    },
    verification: {
      claims: [onlineClaim],
      summary: {
        verifiedCount: 0,
        partiallyVerifiedCount: 0,
        contradictedCount: onlineClaim.verificationStatus === "contradicted" ? 1 : 0,
        unverifiedCount: 0,
      },
      unverifiedClaims: [],
      limitations: [],
    },
    progress: [],
  };
}

describe("Channel-Level Verification Status", () => {
  it("1. derives GitHub partially_verified, Twitter partially_verified, YouTube contradicted independently", () => {
    const orchestration = makeOrchestration(["GitHub", "Twitter", "YouTube"], {
      id: "claim-9",
      section: "online_presence",
      statement: "Linear maintains active official profiles on GitHub, Twitter, and YouTube.",
      classification: "fact",
      verificationStatus: "contradicted",
      citationIds: ["src-9", "src-23"],
      verificationNotes: "YouTube is contradicted by Analook.",
      evidenceStrength: "moderate",
      assertionDetails: [
        {
          assertion: "GitHub",
          status: "partially_verified",
          citationIds: ["src-9"],
        },
        {
          assertion: "Twitter",
          status: "partially_verified",
          citationIds: ["src-9", "src-23"],
        },
        {
          assertion: "YouTube",
          status: "contradicted",
          citationIds: ["src-23"],
        },
      ],
    });

    const report = generateBusinessReport(orchestration);
    expect(report.onlinePresence.channelDetails).toEqual([
      {
        name: "GitHub",
        citationIds: ["src-9"],
        verificationStatus: "partially_verified",
      },
      {
        name: "Twitter",
        citationIds: ["src-9", "src-23"],
        verificationStatus: "partially_verified",
      },
      {
        name: "YouTube",
        citationIds: ["src-23"],
        verificationStatus: "contradicted",
      },
    ]);
    // Aggregate claim status remains contradicted
    expect(report.onlinePresence.findings[0].verificationStatus).toBe(
      "contradicted"
    );
  });

  it("2. keeps verified channels verified when another channel in the same claim is contradicted", () => {
    const orchestration = makeOrchestration(["Website", "YouTube"], {
      id: "claim-9",
      section: "online_presence",
      statement: "Linear operates official website linear.app and YouTube.",
      classification: "fact",
      verificationStatus: "contradicted",
      citationIds: ["src-1", "src-23"],
      verificationNotes: "Website verified; YouTube contradicted.",
      evidenceStrength: "moderate",
      assertionDetails: [
        {
          assertion: "Linear operates official website linear.app",
          status: "verified",
          citationIds: ["src-1"],
        },
        {
          assertion: "YouTube profile exists",
          status: "contradicted",
          citationIds: ["src-23"],
        },
      ],
    });

    const report = generateBusinessReport(orchestration);
    expect(report.onlinePresence.channelDetails).toEqual([
      {
        name: "Website",
        citationIds: ["src-1"],
        verificationStatus: "verified",
      },
      {
        name: "YouTube",
        citationIds: ["src-23"],
        verificationStatus: "contradicted",
      },
    ]);
  });

  it("3. marks missing channel assertion as unverified rather than guessing", () => {
    const orchestration = makeOrchestration(["GitHub", "LinkedIn"], {
      id: "claim-9",
      section: "online_presence",
      statement: "Linear maintains GitHub and LinkedIn.",
      classification: "fact",
      verificationStatus: "partially_verified",
      citationIds: ["src-9"],
      verificationNotes: "Only GitHub was assessed.",
      evidenceStrength: "weak",
      assertionDetails: [
        {
          assertion: "GitHub profile exists",
          status: "partially_verified",
          citationIds: ["src-9"],
        },
      ],
    });

    const report = generateBusinessReport(orchestration);
    expect(report.onlinePresence.channelDetails).toEqual([
      {
        name: "GitHub",
        citationIds: ["src-9"],
        verificationStatus: "partially_verified",
      },
      {
        name: "LinkedIn",
        citationIds: [],
        verificationStatus: "unverified",
      },
    ]);
  });

  it("4. does NOT inherit aggregate status from a composite claim that lacks assertionDetails", () => {
    const orchestration = makeOrchestration(["GitHub", "Twitter", "YouTube"], {
      id: "claim-9",
      section: "online_presence",
      statement: "Linear maintains profiles on GitHub, Twitter, and YouTube.",
      classification: "fact",
      verificationStatus: "contradicted",
      citationIds: ["src-9", "src-23"],
      verificationNotes: "Composite claim without assertionDetails.",
      evidenceStrength: "moderate",
      assertionDetails: undefined,
    });

    const report = generateBusinessReport(orchestration);
    expect(report.onlinePresence.channelDetails).toEqual([
      { name: "GitHub", citationIds: [], verificationStatus: "unverified" },
      { name: "Twitter", citationIds: [], verificationStatus: "unverified" },
      { name: "YouTube", citationIds: [], verificationStatus: "unverified" },
    ]);
  });

  it("5. preserves channel-specific citation IDs in Markdown export", () => {
    const orchestration = makeOrchestration(["GitHub", "YouTube"], {
      id: "claim-9",
      section: "online_presence",
      statement: "Linear maintains GitHub and YouTube.",
      classification: "fact",
      verificationStatus: "contradicted",
      citationIds: ["src-9", "src-23"],
      verificationNotes: "Mixed.",
      evidenceStrength: "moderate",
      assertionDetails: [
        {
          assertion: "GitHub",
          status: "partially_verified",
          citationIds: ["src-9"],
        },
        {
          assertion: "YouTube",
          status: "contradicted",
          citationIds: ["src-23"],
        },
      ],
    });

    const report = generateBusinessReport(orchestration);
    const md = formatReportAsMarkdown(report);
    expect(md).toContain("Channels: GitHub [9], YouTube [23]");
  });
});
