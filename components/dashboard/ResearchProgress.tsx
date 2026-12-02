import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { ResearchProgressEvent, ResearchStage } from "@/types/research";

const PIPELINE_STAGES: Array<{
  stage: ResearchStage;
  label: string;
  description: string;
}> = [
  {
    stage: "planning",
    label: "1. Research Planning",
    description: "Design targeted, non-redundant search queries.",
  },
  {
    stage: "searching",
    label: "2. Public Web Search",
    description: "Retrieve public web sources via Tavily Search API.",
  },
  {
    stage: "collecting_evidence",
    label: "3. Evidence Collection",
    description: "Normalize, categorize, and deduplicate retrieved URLs.",
  },
  {
    stage: "analyzing",
    label: "4. Business Analysis",
    description: "Synthesize offerings, customers, online presence, and 3 opportunities.",
  },
  {
    stage: "verifying",
    label: "5. Claim & Citation Verification",
    description: "Validate every factual claim and reject ungrounded citations.",
  },
  {
    stage: "generating_report",
    label: "6. Report Generation",
    description: "Assemble the structured one-page Business Research Brief.",
  },
];

interface ResearchProgressProps {
  isLoading: boolean;
  progress: ResearchProgressEvent[];
  failedStage: ResearchStage | null;
  errorMessage: string | null;
}

export function ResearchProgress({
  isLoading,
  progress,
  failedStage,
  errorMessage,
}: ResearchProgressProps) {
  const eventByStage = new Map<ResearchStage, ResearchProgressEvent>();
  for (const ev of progress) {
    eventByStage.set(ev.stage, ev);
  }

  const hasCompleted = eventByStage.has("completed");

  function getStageState(
    stage: ResearchStage,
    index: number
  ): "completed" | "active" | "failed" | "pending" {
    if (failedStage === stage) {
      return "failed";
    }
    if (hasCompleted || eventByStage.has(stage)) {
      return "completed";
    }
    if (isLoading && index === 0) {
      return "active";
    }
    return "pending";
  }

  return (
    <Card
      id="pipeline"
      title="Agent Pipeline Execution"
      subtitle="Synchronous server execution: all 6 stages run sequentially in one request and report verified results upon completion (progress is never simulated)."
      action={
        isLoading ? (
          <Badge variant="accent">Running on Server</Badge>
        ) : failedStage || errorMessage ? (
          <Badge variant="contradicted">Failed</Badge>
        ) : hasCompleted ? (
          <Badge variant="verified">Completed</Badge>
        ) : (
          <Badge variant="neutral">Idle</Badge>
        )
      }
      className="no-print"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PIPELINE_STAGES.map((item, idx) => {
          const state = getStageState(item.stage, idx);
          const recordedEvent = eventByStage.get(item.stage);

          const borderClass =
            state === "completed"
              ? "border-emerald-200 bg-emerald-50/40"
              : state === "active"
                ? "border-orange-300 bg-orange-50/60"
                : state === "failed"
                  ? "border-rose-200 bg-rose-50/60"
                  : "border-[#E5E4DF] bg-[#FAF9F6]";

          return (
            <div
              key={item.stage}
              className={`rounded-lg border p-3.5 transition-colors ${borderClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-900">
                  {item.label}
                </span>
                {state === "completed" && <Badge variant="verified">Done</Badge>}
                {state === "active" && <Badge variant="accent">In Progress</Badge>}
                {state === "failed" && <Badge variant="contradicted">Failed</Badge>}
                {state === "pending" && <Badge variant="neutral">Pending</Badge>}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                {recordedEvent?.message ?? item.description}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
