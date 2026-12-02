import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectCompositeFactualClaim } from "@/agents/verification-agent";
import { validateCitationIds } from "@/lib/citations";
import type {
  BusinessResearchReport,
  GrowthOpportunity,
  OnlineChannelDetail,
  ReportSectionItem,
} from "@/types/report";
import type {
  FactualClaim,
  OrchestrationResult,
  SourceReference,
} from "@/types/research";

function mapClaimsToSectionItems(
  claims: FactualClaim[],
  section: FactualClaim["section"],
  sources: SourceReference[]
): ReportSectionItem[] {
  return claims
    .filter(
      (claim) =>
        claim.section === section && claim.classification !== "recommendation"
    )
    .map((claim) => ({
      statement: claim.statement,
      classification: claim.classification === "fact" ? "fact" : "inference",
      verificationStatus: claim.verificationStatus,
      citationIds: validateCitationIds(claim.citationIds, sources).validIds,
      verificationNotes: claim.verificationNotes,
      evidenceStrength: claim.evidenceStrength,
    }));
}

function textMentionsChannel(text: string, channel: string): boolean {
  const lowerText = text.toLowerCase();
  const lowerChannel = channel.toLowerCase().trim();
  if (!lowerChannel) return false;

  if (lowerChannel === "x" || lowerChannel === "twitter") {
    return /\btwitter\b/i.test(lowerText) || /\bx\b/i.test(lowerText);
  }
  if (lowerChannel === "website") {
    return (
      lowerText.includes("website") ||
      lowerText.includes("official site") ||
      /\.[a-z]{2,}\b/i.test(lowerText)
    );
  }
  return lowerText.includes(lowerChannel);
}

function buildChannelDetails(
  channels: string[],
  onlineClaims: FactualClaim[],
  sources: SourceReference[]
): OnlineChannelDetail[] {
  return channels.map((channel) => {
    const matchedCitations = new Set<string>();
    const matchedStatuses: OnlineChannelDetail["verificationStatus"][] = [];

    for (const claim of onlineClaims) {
      if (claim.assertionDetails && claim.assertionDetails.length > 0) {
        // Use individual assertion assessments directly — never inherit aggregate claim status
        for (const detail of claim.assertionDetails) {
          if (textMentionsChannel(detail.assertion, channel)) {
            const valid = validateCitationIds(detail.citationIds, sources).validIds;
            for (const id of valid) matchedCitations.add(id);
            matchedStatuses.push(
              valid.length === 0 && detail.status !== "contradicted"
                ? "unverified"
                : detail.status
            );
          }
        }
        continue;
      }

      // If no assertionDetails exist, only match non-composite (single-assertion) claims
      const isComposite = detectCompositeFactualClaim(claim.statement).isComposite;
      if (!isComposite && textMentionsChannel(claim.statement, channel)) {
        const valid = validateCitationIds(claim.citationIds, sources).validIds;
        for (const id of valid) matchedCitations.add(id);
        matchedStatuses.push(
          valid.length === 0 && claim.verificationStatus !== "contradicted"
            ? "unverified"
            : claim.verificationStatus
        );
      }
    }

    const citationIds = Array.from(matchedCitations);
    let verificationStatus: OnlineChannelDetail["verificationStatus"] = "unverified";
    if (matchedStatuses.includes("contradicted")) {
      verificationStatus = "contradicted";
    } else if (matchedStatuses.includes("partially_verified")) {
      verificationStatus = "partially_verified";
    } else if (matchedStatuses.includes("verified") && citationIds.length > 0) {
      verificationStatus = "verified";
    }

    return {
      name: channel,
      citationIds,
      verificationStatus,
    };
  });
}

export function generateBusinessReport(
  result: OrchestrationResult
): BusinessResearchReport {
  const { input, research, analysis, verification } = result;
  const sources = research.sources;

  const growthOpportunities = analysis.growthOpportunities.map((opp) => ({
    id: opp.id,
    title: opp.title,
    summary: opp.summary,
    rationale: opp.rationale,
    expectedImpact: opp.expectedImpact,
    nextStep: opp.nextStep,
    classification: "recommendation" as const,
    evidenceCitationIds: validateCitationIds(
      opp.evidenceCitationIds,
      sources
    ).validIds,
  })) as [GrowthOpportunity, GrowthOpportunity, GrowthOpportunity];

  const overviewFacts = mapClaimsToSectionItems(
    verification.claims,
    "overview",
    sources
  );
  const productOfferings = mapClaimsToSectionItems(
    verification.claims,
    "products",
    sources
  );
  const customerSegments = mapClaimsToSectionItems(
    verification.claims,
    "customers",
    sources
  );
  const onlineFindings = mapClaimsToSectionItems(
    verification.claims,
    "online_presence",
    sources
  );
  const competitorFindings = mapClaimsToSectionItems(
    verification.claims,
    "competitors",
    sources
  );

  const usedSourceIds = new Set<string>();
  for (const item of [
    ...overviewFacts,
    ...productOfferings,
    ...customerSegments,
    ...onlineFindings,
    ...competitorFindings,
  ]) {
    for (const id of item.citationIds) {
      usedSourceIds.add(id);
    }
  }
  for (const opp of growthOpportunities) {
    for (const id of opp.evidenceCitationIds) {
      usedSourceIds.add(id);
    }
  }

  const citedSources =
    usedSourceIds.size > 0
      ? sources.filter((s) => usedSourceIds.has(s.id))
      : sources;
  const additionalSources =
    usedSourceIds.size > 0
      ? sources.filter((s) => !usedSourceIds.has(s.id))
      : [];

  const citedSourceIdSet = new Set(citedSources.map((s) => s.id));
  const evidenceExcerpts = research.evidence
    .filter((ev) => citedSourceIdSet.has(ev.sourceId))
    .slice(0, 24)
    .map((ev) => ({
      id: ev.id,
      sourceId: ev.sourceId,
      citationNumber: ev.citationNumber,
      snippet: ev.snippet,
    }));

  return {
    companyName: input.companyName,
    websiteUrl: input.websiteUrl,
    industryHint: input.industryHint,
    generatedAt: new Date().toISOString(),
    overview: {
      summary: analysis.overview.summary,
      keyFacts: overviewFacts,
    },
    productsAndServices: {
      summary: analysis.productsAndServices.summary,
      offerings: productOfferings,
    },
    targetCustomers: {
      summary: analysis.targetCustomers.summary,
      segments: customerSegments,
    },
    onlinePresence: {
      websiteStatus: analysis.onlinePresence.websiteStatus,
      channels: analysis.onlinePresence.channels,
      channelDetails: buildChannelDetails(
        analysis.onlinePresence.channels,
        verification.claims.filter(
          (c) =>
            c.section === "online_presence" &&
            c.classification !== "recommendation"
        ),
        sources
      ),
      findings: onlineFindings,
    },
    competitors: {
      summary: analysis.competitors.summary,
      findings: competitorFindings,
    },
    growthOpportunities,
    verificationAndLimitations: {
      verifiedCount: verification.summary.verifiedCount,
      partiallyVerifiedCount: verification.summary.partiallyVerifiedCount,
      contradictedCount: verification.summary.contradictedCount,
      unverifiedCount: verification.summary.unverifiedCount,
      unverifiedClaims: verification.unverifiedClaims.map((item) => ({
        claim: item.statement,
        section: item.section,
        status: item.status,
        reason: item.reason,
      })),
      limitations: verification.limitations,
    },
    citations: citedSources,
    additionalSources:
      additionalSources.length > 0 ? additionalSources : undefined,
    evidenceExcerpts:
      evidenceExcerpts.length > 0 ? evidenceExcerpts : undefined,
    claims: verification.claims,
  };
}

function formatSectionItems(
  items: ReportSectionItem[],
  sourceLookup: Map<string, SourceReference>
): string[] {
  if (items.length === 0) {
    return ["- No verified items available."];
  }
  return items.flatMap((item) => {
    const refs = item.citationIds
      .map((id) => sourceLookup.get(id))
      .filter((s): s is SourceReference => Boolean(s))
      .map((s) => `[${s.citationNumber}]`)
      .join(" ");
    const statusText =
      item.classification === "inference" &&
      item.verificationStatus === "partially_verified"
        ? "GROUNDED INFERENCE"
        : item.verificationStatus.toUpperCase();
    const tag = `[${item.classification.toUpperCase()} | ${statusText}]`;
    const mainLine = `- ${tag} ${item.statement}${refs ? ` ${refs}` : ""}`;
    if (item.verificationNotes) {
      const strength = item.evidenceStrength
        ? ` (strength: ${item.evidenceStrength})`
        : "";
      return [mainLine, `  - *Verification${strength}:* ${item.verificationNotes}`];
    }
    return [mainLine];
  });
}

export function formatReportAsMarkdown(report: BusinessResearchReport): string {
  const sourceLookup = new Map(report.citations.map((s) => [s.id, s]));

  const lines: string[] = [
    `# Business Research Brief: ${report.companyName}`,
    `Generated: ${report.generatedAt}`,
    report.websiteUrl ? `Website: ${report.websiteUrl}` : "",
    "",
    "## A. Company Overview",
    report.overview.summary,
    ...formatSectionItems(report.overview.keyFacts, sourceLookup),
    "",
    "## B. Products and Services",
    report.productsAndServices.summary,
    ...formatSectionItems(report.productsAndServices.offerings, sourceLookup),
    "",
    "## C. Target Customers",
    report.targetCustomers.summary,
    ...formatSectionItems(report.targetCustomers.segments, sourceLookup),
    "",
    "## D. Online Presence",
    `Website Status: ${report.onlinePresence.websiteStatus}`,
    report.onlinePresence.channelDetails &&
    report.onlinePresence.channelDetails.length > 0
      ? `Channels: ${report.onlinePresence.channelDetails
          .map((ch) => {
            const refs = ch.citationIds
              .map((id) => sourceLookup.get(id))
              .filter((s): s is SourceReference => Boolean(s))
              .map((s) => `[${s.citationNumber}]`)
              .join(" ");
            return refs
              ? `${ch.name} ${refs}`
              : `${ch.name} (${ch.verificationStatus})`;
          })
          .join(", ")}`
      : report.onlinePresence.channels.length > 0
        ? `Channels (unverified): ${report.onlinePresence.channels.join(", ")}`
        : "Channels: None confirmed",
    ...formatSectionItems(report.onlinePresence.findings, sourceLookup),
    "",
    "## E. Competitive Landscape",
    report.competitors.summary,
    ...formatSectionItems(report.competitors.findings, sourceLookup),
    "",
    "## F. Three Actionable Growth Opportunities",
  ];

  report.growthOpportunities.forEach((opp, idx) => {
    const refs = opp.evidenceCitationIds
      .map((id) => sourceLookup.get(id))
      .filter((s): s is SourceReference => Boolean(s))
      .map((s) => `[${s.citationNumber}]`)
      .join(" ");
    lines.push(
      `### ${idx + 1}. ${opp.title}${refs ? ` ${refs}` : ""}`,
      `- **Summary:** ${opp.summary}`,
      `- **Rationale:** ${opp.rationale}`,
      `- **Expected Impact:** ${opp.expectedImpact}`,
      `- **Recommended Next Step:** ${opp.nextStep}`,
      ""
    );
  });

  lines.push(
    "## G. Verification and Limitations",
    `- Verified: ${report.verificationAndLimitations.verifiedCount}`,
    `- Partially Verified: ${report.verificationAndLimitations.partiallyVerifiedCount}`,
    `- Contradicted: ${report.verificationAndLimitations.contradictedCount}`,
    `- Unverified: ${report.verificationAndLimitations.unverifiedCount}`,
    ""
  );

  if (report.verificationAndLimitations.unverifiedClaims.length > 0) {
    lines.push("### Flagged Claims");
    for (const item of report.verificationAndLimitations.unverifiedClaims) {
      lines.push(
        `- **[${item.status.toUpperCase()}] (${item.section}):** ${item.claim} — ${item.reason}`
      );
    }
    lines.push("");
  }

  if (report.verificationAndLimitations.limitations.length > 0) {
    lines.push("### Limitations");
    for (const lim of report.verificationAndLimitations.limitations) {
      lines.push(`- ${lim}`);
    }
    lines.push("");
  }

  lines.push("## H. Sources and Citations");
  if (report.citations.length === 0) {
    lines.push("- No verified public sources were retrieved.");
  } else {
    for (const src of report.citations) {
      const meta = [
        src.sourceTier ? `tier: ${src.sourceTier}` : null,
        src.publishedDate ? `published: ${src.publishedDate}` : null,
        src.retrievedAt ? `retrieved: ${src.retrievedAt.slice(0, 10)}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(
        `- [${src.citationNumber}] ${src.title} (${src.domain}${meta ? `; ${meta}` : ""}) — ${src.url}`
      );
    }
  }

  if (report.additionalSources && report.additionalSources.length > 0) {
    lines.push("", "### Additional Retrieved Sources (Not Directly Cited)");
    for (const src of report.additionalSources) {
      lines.push(`- [${src.citationNumber}] ${src.title} (${src.domain}) — ${src.url}`);
    }
  }

  if (report.evidenceExcerpts && report.evidenceExcerpts.length > 0) {
    lines.push("", "### Audit Trail: Cited Evidence Excerpts");
    for (const excerpt of report.evidenceExcerpts) {
      lines.push(`- **[${excerpt.citationNumber}]** ${excerpt.snippet}`);
    }
  }

  return lines.filter((line) => line !== undefined).join("\n");
}

function sanitizeSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "company"
  );
}

/**
 * Best-effort save of the Markdown brief inside the project's outputs/ directory.
 * Returns the saved relative path, or null if the filesystem is read-only.
 */
export async function saveReportToOutputs(
  report: BusinessResearchReport,
  markdown: string,
  baseDir: string = process.cwd()
): Promise<string | null> {
  try {
    const outputsDir = path.resolve(baseDir, "outputs");
    await mkdir(outputsDir, { recursive: true });
    const stamp = report.generatedAt.replace(/[:.]/g, "-");
    const filename = `${sanitizeSlug(report.companyName)}-${stamp}.md`;
    const targetPath = path.resolve(outputsDir, filename);
    if (!targetPath.startsWith(outputsDir)) {
      return null;
    }
    await writeFile(targetPath, markdown, "utf8");
    return path.relative(baseDir, targetPath);
  } catch {
    return null;
  }
}
