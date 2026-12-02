import { tavily, type TavilySearchOptions } from "@tavily/core";
import { getServerEnv } from "./validation";

export interface TavilyRawResult {
  title?: string;
  url?: string;
  content?: string;
  score?: number;
  publishedDate?: string;
}

export interface TavilyClientLike {
  search: (
    query: string,
    options?: TavilySearchOptions
  ) => Promise<{
    query: string;
    results: TavilyRawResult[];
  }>;
}

export interface NormalizedSearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  score?: number;
  publishedDate?: string;
}

export class TavilyServiceError extends Error {
  constructor(message: string, public readonly causeError?: unknown) {
    super(message);
    this.name = "TavilyServiceError";
  }
}

export function createTavilyClient(apiKey?: string): TavilyClientLike {
  if (typeof window !== "undefined") {
    throw new Error("Tavily client must only be initialized on the server.");
  }

  const resolvedKey = apiKey ?? getServerEnv().TAVILY_API_KEY;
  return tavily({ apiKey: resolvedKey });
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "unknown";
  }
}

/**
 * Normalizes untrusted web snippets by collapsing whitespace and bounding length.
 */
export function sanitizeWebSnippet(text: string, maxLength = 1200): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxLength - 3).trimEnd()}...`;
}

export interface SearchCompanyOptions {
  maxResults?: number;
  searchDepth?: "basic" | "advanced";
  timeoutSeconds?: number;
  client?: TavilyClientLike;
}

export async function searchCompanyEvidence(
  query: string,
  options: SearchCompanyOptions = {}
): Promise<NormalizedSearchResult[]> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    throw new TavilyServiceError("Search query cannot be empty.");
  }

  const client = options.client ?? createTavilyClient();

  try {
    const response = await client.search(trimmedQuery, {
      searchDepth: options.searchDepth ?? "basic",
      maxResults: options.maxResults ?? 5,
      timeout: options.timeoutSeconds ?? 30,
      includeAnswer: false,
      includeRawContent: false,
    });

    const normalized: NormalizedSearchResult[] = [];
    for (const item of response.results ?? []) {
      const url = item.url?.trim();
      const content = item.content?.trim();
      if (!url || !content) {
        continue;
      }

      normalized.push({
        title: item.title?.trim() || extractDomain(url),
        url,
        domain: extractDomain(url),
        snippet: sanitizeWebSnippet(content),
        score: typeof item.score === "number" ? item.score : undefined,
        publishedDate: item.publishedDate?.trim() || undefined,
      });
    }

    return normalized;
  } catch (error) {
    if (error instanceof TavilyServiceError) {
      throw error;
    }
    throw new TavilyServiceError(
      `Tavily search failed for query "${trimmedQuery}".`,
      error
    );
  }
}
