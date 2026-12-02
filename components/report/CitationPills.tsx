import type { SourceReference } from "@/types/research";

interface CitationPillsProps {
  citationIds: string[];
  sourceLookup: Record<string, SourceReference>;
}

export function CitationPills({
  citationIds,
  sourceLookup,
}: CitationPillsProps) {
  const validSources = citationIds
    .map((id) => sourceLookup[id])
    .filter((src): src is SourceReference => Boolean(src));

  if (validSources.length === 0) {
    return (
      <span className="text-xs italic text-stone-400">No source cited</span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {validSources.map((src) => (
        <a
          key={src.id}
          href={`#source-${src.id}`}
          title={`${src.title} (${src.domain})`}
          className="inline-flex items-center rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-orange-700 transition-colors hover:bg-orange-100"
        >
          [{src.citationNumber}]
        </a>
      ))}
    </span>
  );
}
