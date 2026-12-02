import { NextResponse } from "next/server";
import { saveReportToOutputs } from "@/agents/report-generator";
import { GeminiServiceError } from "@/lib/gemini";
import {
  OrchestrationError,
  runBusinessResearchReportPipeline,
} from "@/lib/orchestrator";
import { TavilyServiceError } from "@/lib/tavily";
import {
  EnvValidationError,
  getServerEnv,
  researchInputSchema,
} from "@/lib/validation";

export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({
    status: "ok",
    endpoint: "/api/research",
    method: "POST",
  });
}

export async function POST(request: Request) {
  // 1. Validate server-side API credentials before running any research
  try {
    getServerEnv();
  } catch (error) {
    const message =
      error instanceof EnvValidationError
        ? error.message
        : "Server API credentials are not configured.";
    return NextResponse.json(
      {
        success: false,
        error: message,
        code: "MISSING_CREDENTIALS",
      },
      { status: 503 }
    );
  }

  // 2. Parse request body safely
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: "Request body must be valid JSON.",
        code: "INVALID_JSON",
      },
      { status: 400 }
    );
  }

  // 3. Validate input with Zod
  const parsed = researchInputSchema.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "input",
      message: issue.message,
    }));
    return NextResponse.json(
      {
        success: false,
        error: issues[0]?.message || "Invalid research input.",
        issues,
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  // 4. Execute multi-stage research, verification, and report generation pipeline
  try {
    const result = await runBusinessResearchReportPipeline(parsed.data);
    const savedPath = await saveReportToOutputs(result.report, result.markdown);

    return NextResponse.json(
      {
        success: true,
        report: result.report,
        markdown: result.markdown,
        progress: result.progress,
        savedPath,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof OrchestrationError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          stage: error.stage,
          code: "ORCHESTRATION_FAILED",
        },
        { status: 502 }
      );
    }

    if (
      error instanceof GeminiServiceError ||
      error instanceof TavilyServiceError
    ) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          code: "UPSTREAM_SERVICE_ERROR",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "An unexpected server error occurred while generating the report.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
