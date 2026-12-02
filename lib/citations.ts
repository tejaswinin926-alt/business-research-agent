import { normalizeSourceUrl } from "@/agents/web-researcher";
import { extractDomain } from "@/lib/tavily";
import type {
  ResearchEvidence,
  SourceReference,
  SourceTier,
  WebResearchResult,
} from "@/types/research";

const REPUTABLE_SECONDARY_DOMAINS = new Set([
  "pitchbook.com",
  "tour.pitchbook.com",
  "crunchbase.com",
  "sec.gov",
  "reuters.com",
  "bloomberg.com",
  "wsj.com",
  "ft.com",
  "techcrunch.com",
  "forbes.com",
  "businesswire.com",
  "prnewswire.com",
  "research.contrary.com",
  "contrary.com",
  "metronome.com",
  "github.com",
  "wikipedia.org",
  "en.wikipedia.org",
]);

const COMMUNITY_OR_UGC_PATH_SEGMENTS = [
  "/community/",
  "/forum/",
  "/forums/",
  "/discuss/",
  "/discussions/",
  "/issues/",
  "/support/tickets/",
];

function matchesDomainOrSubdomain(domain: string, baseDomain: string): boolean {
  const cleanDomain = domain.toLowerCase().replace(/^www\./, "");
  const cleanBase = baseDomain.toLowerCase().replace(/^www\./, "");
  return cleanDomain === cleanBase || cleanDomain.endsWith(`.${cleanBase}`);
}

/**
 * Classifies a source URL/domain into primary, reputable_secondary, or weak_secondary.
 * Official-domain URLs that point to community/forum/UGC paths are downgraded to reputable_secondary
 * rather than blindly treated as authoritative primary documentation.
 */
export function classifySourceTier(
  urlOrDomain: string,
  officialDomain?: string
): SourceTier {
  const isUrl = urlOrDomain.includes("://");
  const domain = (
    isUrl ? extractDomain(urlOrDomain) : urlOrDomain
  )
    .toLowerCase()
    .replace(/^www\./, "");

  if (officialDomain) {
    const cleanOfficial = officialDomain.toLowerCase().replace(/^www\./, "");
    if (matchesDomainOrSubdomain(domain, cleanOfficial)) {
      if (isUrl) {
        try {
          const pathname = new URL(urlOrDomain).pathname.toLowerCase();
          if (
            COMMUNITY_OR_UGC_PATH_SEGMENTS.some((seg) =>
              pathname.includes(seg)
            )
          ) {
            return "reputable_secondary";
          }
        } catch {
          return "weak_secondary";
        }
      }
      return "primary";
    }
  }

  for (const reputable of REPUTABLE_SECONDARY_DOMAINS) {
    if (matchesDomainOrSubdomain(domain, reputable)) {
      return "reputable_secondary";
    }
  }

  return "weak_secondary";
}

export function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Normalizes and deduplicates collected evidence and sources while preserving
 * original Tavily URLs, titles, domains, snippets, and publication dates.
 */
export function normalizeEvidenceCollection(
  research: WebResearchResult,
  officialDomain?: string
): WebResearchResult {
  const sourceByNormalizedUrl = new Map<string, SourceReference>();
  const oldSourceIdToNewSource = new Map<string, SourceReference>();
  const nowIso = new Date().toISOString();

  for (const source of research.sources) {
    if (!isValidHttpUrl(source.url)) {
      continue;
    }

    const normalizedUrl = normalizeSourceUrl(source.url);
    let canonical = sourceByNormalizedUrl.get(normalizedUrl);
    if (!canonical) {
      const citationNumber = sourceByNormalizedUrl.size + 1;
      const tier =
        source.sourceTier ?? classifySourceTier(source.url, officialDomain);
      canonical = {
        id: `src-${citationNumber}`,
        citationNumber,
        title: source.title.trim() || source.domain,
        url: source.url.trim(),
        domain: source.domain.trim(),
        sourceTier: tier,
        publishedDate: source.publishedDate,
        retrievedAt: source.retrievedAt ?? nowIso,
        score: source.score,
      };
      sourceByNormalizedUrl.set(normalizedUrl, canonical);
    }

    oldSourceIdToNewSource.set(source.id, canonical);
  }

  const normalizedEvidence: ResearchEvidence[] = [];
  const seenSnippets = new Set<string>();

  for (const item of research.evidence) {
    const mappedSource =
      oldSourceIdToNewSource.get(item.sourceId) ??
      sourceByNormalizedUrl.get(normalizeSourceUrl(item.url));
    if (!mappedSource) {
      continue;
    }

    const snippet = item.snippet.replace(/\s+/g, " ").trim();
    if (!snippet) {
      continue;
    }

    const dedupKey = `${mappedSource.id}::${snippet.slice(0, 140)}`;
    if (seenSnippets.has(dedupKey)) {
      continue;
    }
    seenSnippets.add(dedupKey);

    normalizedEvidence.push({
      id: `ev-${normalizedEvidence.length + 1}`,
      sourceId: mappedSource.id,
      citationNumber: mappedSource.citationNumber,
      url: mappedSource.url,
      title: mappedSource.title,
      domain: mappedSource.domain,
      snippet,
      category: item.category,
      query: item.query,
      sourceTier: mappedSource.sourceTier,
      publishedDate: mappedSource.publishedDate ?? item.publishedDate,
      retrievedAt: mappedSource.retrievedAt ?? item.retrievedAt ?? nowIso,
      score: item.score,
    });
  }

  return {
    sources: Array.from(sourceByNormalizedUrl.values()),
    evidence: normalizedEvidence,
    failedQueries: research.failedQueries,
  };
}

export interface CitationValidationResult {
  validIds: string[];
  invalidIds: string[];
}

/**
 * Verifies that every cited source ID exists in the retrieved source list.
 */
export function validateCitationIds(
  citationIds: string[],
  sources: SourceReference[]
): CitationValidationResult {
  const validSourceMap = new Set(sources.map((s) => s.id));
  const seenValid = new Set<string>();
  const seenInvalid = new Set<string>();
  const validIds: string[] = [];
  const invalidIds: string[] = [];

  for (const rawId of citationIds) {
    const id = rawId.trim();
    if (!id) {
      continue;
    }
    if (validSourceMap.has(id)) {
      if (!seenValid.has(id)) {
        seenValid.add(id);
        validIds.push(id);
      }
    } else if (!seenInvalid.has(id)) {
      seenInvalid.add(id);
      invalidIds.push(id);
    }
  }

  return { validIds, invalidIds };
}

/**
 * Ensures every source URL is a valid http(s) URL that originated from retrieved search results.
 */
export function verifyCitationUrlIntegrity(
  sources: SourceReference[],
  retrievedUrls: Set<string>
): { valid: boolean; invalidUrls: string[] } {
  const invalidUrls: string[] = [];
  for (const source of sources) {
    if (!isValidHttpUrl(source.url) || !retrievedUrls.has(source.url)) {
      invalidUrls.push(source.url);
    }
  }
  return {
    valid: invalidUrls.length === 0,
    invalidUrls,
  };
}

export function buildSourceLookup(
  sources: SourceReference[]
): Record<string, SourceReference> {
  const lookup: Record<string, SourceReference> = {};
  for (const source of sources) {
    lookup[source.id] = source;
  }
  return lookup;
}
