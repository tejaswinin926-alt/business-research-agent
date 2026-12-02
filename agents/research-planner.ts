import { z } from "zod";
import { generateStructuredJson, type GeminiClientLike } from "@/lib/gemini";
import { extractDomain } from "@/lib/tavily";
import { researchInputSchema } from "@/lib/validation";
import type {
  EvidenceCategory,
  PlannedSearchQuery,
  ResearchInput,
  ResearchPlan,
} from "@/types/research";

const plannedQuerySchema = z.object({
  query: z.string().trim().min(3).max(160),
  category: z.enum([
    "overview",
    "products",
    "customers",
    "online_presence",
    "growth",
    "general",
  ]),
  rationale: z.string().trim().min(5).max(240),
});

const researchPlanResponseSchema = z.object({
  normalizedCompanyName: z.string().trim().min(2).max(120),
  queries: z.array(plannedQuerySchema).min(3).max(8),
});

const PLANNER_SYSTEM_INSTRUCTION = `You are a senior business research planner.
Given a company name (and optional website or industry hint), design a concise, non-redundant set of 5 to 6 web search queries to gather factual public information.

Coverage requirements:
1. "overview": Official company description, headquarters/location, founding/background, core business model.
2. "products": Main products, services, pricing tiers, or platform capabilities.
3. "customers": Target customer segments, industries served, or notable public use cases.
4. "online_presence": Official website, social/developer/community channels, reviews, or brand visibility.
5. "growth": Competitors, market positioning, recent product launches, or expansion signals.

Rules:
- Avoid duplicate or near-duplicate queries.
- Keep queries specific to the target company so results are relevant.
- Return valid JSON only matching the requested schema.`;

function deduplicateQueries(
  rawQueries: Array<{
    query: string;
    category: EvidenceCategory;
    rationale: string;
  }>
): PlannedSearchQuery[] {
  const seen = new Set<string>();
  const deduped: PlannedSearchQuery[] = [];

  for (const item of rawQueries) {
    const normalizedKey = item.query.toLowerCase().replace(/\s+/g, " ").trim();
    if (!normalizedKey || seen.has(normalizedKey)) {
      continue;
    }
    seen.add(normalizedKey);
    deduped.push({
      id: `q-${deduped.length + 1}`,
      query: item.query.trim(),
      category: item.category,
      rationale: item.rationale.trim(),
    });
  }

  return deduped;
}

export interface PlanResearchOptions {
  geminiClient?: GeminiClientLike;
}

export async function planCompanyResearch(
  input: ResearchInput,
  options: PlanResearchOptions = {}
): Promise<ResearchPlan> {
  const validated = researchInputSchema.parse(input);

  const promptParts = [
    `Company Name: ${validated.companyName}`,
    validated.websiteUrl ? `Website URL: ${validated.websiteUrl}` : null,
    validated.industryHint ? `Industry Hint: ${validated.industryHint}` : null,
    "",
    "Return JSON with shape:",
    '{ "normalizedCompanyName": string, "queries": [{ "query": string, "category": "overview" | "products" | "customers" | "online_presence" | "growth" | "general", "rationale": string }] }',
  ]
    .filter(Boolean)
    .join("\n");

  const aiPlan = await generateStructuredJson({
    prompt: promptParts,
    systemInstruction: PLANNER_SYSTEM_INSTRUCTION,
    schema: researchPlanResponseSchema,
    temperature: 0.1,
    stageContext: "planning",
    client: options.geminiClient,
  });

  const officialDomain = validated.websiteUrl
    ? extractDomain(validated.websiteUrl)
    : undefined;
  const hasValidOfficialDomain =
    Boolean(officialDomain) && officialDomain !== "unknown";

  const candidateQueries = [...aiPlan.queries];
  if (hasValidOfficialDomain && officialDomain) {
    const hasSiteQuery = candidateQueries.some((q) =>
      q.query.toLowerCase().includes(`site:${officialDomain.toLowerCase()}`)
    );
    if (!hasSiteQuery) {
      candidateQueries.unshift(
        {
          query: `site:${officialDomain} pricing plans features`,
          category: "products",
          rationale: "Retrieve official product and pricing documentation.",
        },
        {
          query: `site:${officialDomain} about customers security`,
          category: "overview",
          rationale: "Retrieve official company overview, customer, and security pages.",
        }
      );
    }
  }

  const queries = deduplicateQueries(candidateQueries).slice(0, 8);
  if (queries.length === 0) {
    throw new Error("Research planner produced zero usable queries.");
  }

  return {
    companyName: validated.companyName,
    normalizedCompanyName: aiPlan.normalizedCompanyName,
    officialDomain: hasValidOfficialDomain ? officialDomain : undefined,
    queries,
  };
}
