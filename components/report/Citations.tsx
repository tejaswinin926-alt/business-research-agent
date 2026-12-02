import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { SourceReference, SourceTier } from "@/types/research";

const TIER_LABELS: Record<SourceTier, string> = {
  primary: "Primary",
  reputable_secondary: "Reputable Secondary",
  weak_secondary: "Weak Secondary",
};

const TIER_VARIANTS: Record<SourceTier, "verified" | "accent" | "neutral"> = {
  primary: "verified",
  reputable_secondary: "accent",
  weak_secondary: "neutral",
};

interface CitationsProps {
  citations: SourceReference[];
}

export function Citations({ citations }: CitationsProps) {
  return (
    <Card
      id="citations"
      title="G. Sources and Citations"
      subtitle="All URLs were retrieved directly from public Tavily web search results."
    >
      {citations.length === 0 ? (
        <p className="text-sm italic text-stone-500">
          No external sources were retrieved for this report.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {citations.map((src) => (
            <li
              key={src.id}
              id={`source-${src.id}`}
              className="flex flex-col gap-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold text-orange-700">
                    [{src.citationNumber}]
                  </span>
                  <span className="truncate text-sm font-medium text-stone-900">
                    {src.title}
                  </span>
                </div>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 block truncate text-xs text-orange-700 underline-offset-2 hover:underline"
                >
                  {src.url}
                </a>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-stone-500">
                {src.sourceTier && (
                  <Badge variant={TIER_VARIANTS[src.sourceTier]}>
                    {TIER_LABELS[src.sourceTier]}
                  </Badge>
                )}
                <span className="rounded border border-stone-200 bg-white px-2 py-0.5 font-mono text-[11px]">
                  {src.domain}
                </span>
                {src.publishedDate && (
                  <span className="text-[11px]">Pub: {src.publishedDate}</span>
                )}
                {src.retrievedAt && (
                  <span className="text-[11px]">
                    Ret: {src.retrievedAt.slice(0, 10)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
