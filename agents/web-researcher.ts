import { classifySourceTier } from "@/lib/citations";
import {
  searchCompanyEvidence,
  type NormalizedSearchResult,
  type TavilyClientLike,
} from "@/lib/tavily";
import type {
  ResearchEvidence,
  ResearchPlan,
  SourceReference,
  WebResearchResult,
} from "@/types/research";

export class WebResearchError extends Error {
  constructor(message: string, public readonly causeError?: unknown) {
    super(message);
    this.name = "WebResearchError";
  }
}

const IGNORED_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "collapsible",
  "srsltid",
  "mc_cid",
  "mc_eid",
  "hscid",
  "_hsenc",
  "_hsmi",
]);

export function normalizeSourceUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    // Strip tracking and ephemeral UI-state parameters while preserving meaningful content params
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (IGNORED_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = "";
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    parsed.pathname = pathname;
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export interface ExecuteWebResearchOptions {
  tavilyClient?: TavilyClientLike;
  maxResultsPerQuery?: number;
  searchDepth?: "basic" | "advanced";
}

export async function executeWebResearch(
  plan: ResearchPlan,
  options: ExecuteWebResearchOptions = {}
): Promise<WebResearchResult> {
  if (!plan.queries.length) {
    throw new WebResearchError("Cannot execute web research with an empty plan.");
  }

  const sourcesByUrl = new Map<string, SourceReference>();
  const evidenceList: ResearchEvidence[] = [];
  const seenEvidenceKeys = new Set<string>();
  const failedQueries: Array<{ query: string; reason: string }> = [];
  const retrievedAt = new Date().toISOString();

  for (const plannedQuery of plan.queries) {
    let results: NormalizedSearchResult[];
    try {
      results = await searchCompanyEvidence(plannedQuery.query, {
        maxResults: options.maxResultsPerQuery ?? 4,
        searchDepth: options.searchDepth ?? "basic",
        client: options.tavilyClient,
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Unknown search error";
      failedQueries.push({ query: plannedQuery.query, reason });
      continue;
    }

    for (const item of results) {
      const normalizedUrl = normalizeSourceUrl(item.url);
      let source = sourcesByUrl.get(normalizedUrl);

      if (!source) {
        const citationNumber = sourcesByUrl.size + 1;
        // Prefer the normalized URL when rawUrl only differed by stripped UI/tracking params
        const cleanUrl =
          normalizedUrl.length < item.url.trim().length
            ? normalizedUrl
            : item.url.trim();
        source = {
          id: `src-${citationNumber}`,
          citationNumber,
          title: item.title,
          url: cleanUrl,
          domain: item.domain,
          sourceTier: classifySourceTier(cleanUrl, plan.officialDomain),
          publishedDate: item.publishedDate,
          retrievedAt,
          score: item.score,
        };
        sourcesByUrl.set(normalizedUrl, source);
      }

      // Deduplicate identical snippet from the same source across queries
      const evidenceKey = `${source.id}::${item.snippet.slice(0, 120)}`;
      if (seenEvidenceKeys.has(evidenceKey)) {
        continue;
      }
      seenEvidenceKeys.add(evidenceKey);

      evidenceList.push({
        id: `ev-${evidenceList.length + 1}`,
        sourceId: source.id,
        citationNumber: source.citationNumber,
        url: source.url,
        title: source.title,
        domain: source.domain,
        snippet: item.snippet,
        category: plannedQuery.category,
        query: plannedQuery.query,
        sourceTier: source.sourceTier,
        publishedDate: item.publishedDate,
        retrievedAt,
        score: item.score,
      });
    }
  }

  if (failedQueries.length === plan.queries.length) {
    throw new WebResearchError(
      `All ${plan.queries.length} web search queries failed. Last error: ${
        failedQueries[failedQueries.length - 1]?.reason ?? "Unknown error"
      }`
    );
  }

  return {
    sources: Array.from(sourcesByUrl.values()),
    evidence: evidenceList,
    failedQueries,
  };
}
