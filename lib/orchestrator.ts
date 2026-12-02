import { analyzeBusinessEvidence } from "@/agents/business-analyst";
import { planCompanyResearch } from "@/agents/research-planner";
import {
  formatReportAsMarkdown,
  generateBusinessReport,
} from "@/agents/report-generator";
import { verifyBusinessClaims } from "@/agents/verification-agent";
import { executeWebResearch } from "@/agents/web-researcher";
import { normalizeEvidenceCollection } from "@/lib/citations";
import {
  runWithGeminiPipelineContext,
  type GeminiClientLike,
} from "@/lib/gemini";
import type { TavilyClientLike } from "@/lib/tavily";
import { researchInputSchema } from "@/lib/validation";
import type { BusinessResearchReport } from "@/types/report";
import type {
  EvidenceCategory,
  OrchestrationResult,
  ResearchEvidence,
  ResearchInput,
  ResearchProgressEvent,
  ResearchStage,
  WebResearchResult,
} from "@/types/research";

export class OrchestrationError extends Error {
  constructor(
    public readonly stage: ResearchStage,
    message: string,
    public readonly causeError?: unknown
  ) {
    super(`[${stage}] ${message}`);
    this.name = "OrchestrationError";
  }
}

export interface OrchestrateOptions {
  geminiClient?: GeminiClientLike;
  tavilyClient?: TavilyClientLike;
  maxResultsPerQuery?: number;
  onProgress?: (event: ResearchProgressEvent) => void;
}

export function categorizeAndSummarizeEvidence(research: WebResearchResult): {
  totalSources: number;
  totalEvidence: number;
  byCategory: Record<EvidenceCategory, number>;
} {
  const byCategory: Record<EvidenceCategory, number> = {
    overview: 0,
    products: 0,
    customers: 0,
    online_presence: 0,
    growth: 0,
    general: 0,
  };

  for (const item of research.evidence) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
  }

  return {
    totalSources: research.sources.length,
    totalEvidence: research.evidence.length,
    byCategory,
  };
}

export async function runResearchOrchestration(
  rawInput: ResearchInput,
  options: OrchestrateOptions = {}
): Promise<OrchestrationResult> {
  return runWithGeminiPipelineContext(async () => {
  const progress: ResearchProgressEvent[] = [];

  const emit = (stage: ResearchStage, message: string) => {
    const event: ResearchProgressEvent = {
      stage,
      message,
      timestamp: new Date().toISOString(),
    };
    progress.push(event);
    options.onProgress?.(event);
  };

  // Stage 0: Input validation
  let validatedInput: ResearchInput;
  try {
    validatedInput = researchInputSchema.parse(rawInput);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid research input.";
    emit("failed", message);
    throw new OrchestrationError("planning", message, error);
  }

  // Stage 1: Research Planning
  emit("planning", `Planning research queries for ${validatedInput.companyName}.`);
  let plan;
  try {
    plan = await planCompanyResearch(validatedInput, {
      geminiClient: options.geminiClient,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Research planning failed.";
    emit("failed", message);
    throw new OrchestrationError("planning", message, error);
  }

  // Stage 2: Web Research
  emit(
    "searching",
    `Executing ${plan.queries.length} public web search queries.`
  );
  let research: WebResearchResult;
  try {
    research = await executeWebResearch(plan, {
      tavilyClient: options.tavilyClient,
      maxResultsPerQuery: options.maxResultsPerQuery,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Web research failed.";
    emit("failed", message);
    throw new OrchestrationError("searching", message, error);
  }

  // Stage 3: Evidence Collection & Normalization
  const normalizedResearch = normalizeEvidenceCollection(
    research,
    plan.officialDomain
  );
  const summary = categorizeAndSummarizeEvidence(normalizedResearch);
  emit(
    "collecting_evidence",
    `Collected ${summary.totalEvidence} evidence snippets across ${summary.totalSources} unique sources.`
  );

  // Stage 4: Business Analysis
  emit("analyzing", "Analyzing evidence and synthesizing structured findings.");
  let analysis;
  try {
    analysis = await analyzeBusinessEvidence(
      {
        input: validatedInput,
        sources: normalizedResearch.sources,
        evidence: normalizedResearch.evidence,
      },
      { geminiClient: options.geminiClient }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Business analysis failed.";
    emit("failed", message);
    throw new OrchestrationError("analyzing", message, error);
  }

  // Stage 5: Verification
  emit("verifying", "Verifying factual claims and citation integrity.");
  let verification;
  try {
    verification = await verifyBusinessClaims(
      {
        analysis,
        sources: normalizedResearch.sources,
        evidence: normalizedResearch.evidence,
      },
      { geminiClient: options.geminiClient }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Claim verification failed.";
    emit("failed", message);
    throw new OrchestrationError("verifying", message, error);
  }

  emit("completed", "Research orchestration completed successfully.");

  return {
    input: validatedInput,
    plan,
    research: normalizedResearch,
    analysis,
    verification,
    progress,
  };
  });
}

export interface FullResearchPipelineResult {
  report: BusinessResearchReport;
  markdown: string;
  progress: ResearchProgressEvent[];
}

export async function runBusinessResearchReportPipeline(
  rawInput: ResearchInput,
  options: OrchestrateOptions = {}
): Promise<FullResearchPipelineResult> {
  const orchestration = await runResearchOrchestration(rawInput, options);

  const generatingEvent: ResearchProgressEvent = {
    stage: "generating_report",
    message: "Generating structured one-page Business Research Brief.",
    timestamp: new Date().toISOString(),
  };
  options.onProgress?.(generatingEvent);

  const report = generateBusinessReport(orchestration);
  const markdown = formatReportAsMarkdown(report);

  const completedEvent: ResearchProgressEvent = {
    stage: "completed",
    message: "Business Research Brief generated successfully.",
    timestamp: new Date().toISOString(),
  };
  options.onProgress?.(completedEvent);

  return {
    report,
    markdown,
    progress: [...orchestration.progress, generatingEvent, completedEvent],
  };
}

export type { ResearchEvidence };
