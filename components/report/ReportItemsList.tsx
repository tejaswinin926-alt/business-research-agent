import { Badge } from "@/components/ui/Badge";
import { CitationPills } from "@/components/report/CitationPills";
import type { ReportSectionItem } from "@/types/report";
import type { SourceReference, VerificationStatus } from "@/types/research";

const STATUS_LABEL: Record<VerificationStatus, string> = {
  verified: "Verified",
  partially_verified: "Partially Verified",
  contradicted: "Contradicted",
  unverified: "Unverified",
};

interface ReportItemsListProps {
  items: ReportSectionItem[];
  sourceLookup: Record<string, SourceReference>;
  emptyText?: string;
}

export function ReportItemsList({
  items,
  sourceLookup,
  emptyText = "No items recorded for this section.",
}: ReportItemsListProps) {
  if (items.length === 0) {
    return <p className="text-sm italic text-stone-500">{emptyText}</p>;
  }

  return (
    <ul className="space-y-2.5">
      {items.map((item, idx) => (
        <li
          key={`${idx}-${item.statement.slice(0, 24)}`}
          className="rounded-lg border border-[#ECEBE6] bg-[#FAF9F6] px-3.5 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={item.classification}>
                {item.classification === "fact" ? "Fact" : "Inference"}
              </Badge>
              <Badge variant={item.verificationStatus}>
                {STATUS_LABEL[item.verificationStatus]}
              </Badge>
            </div>
            <CitationPills
              citationIds={item.citationIds}
              sourceLookup={sourceLookup}
            />
          </div>
          <p className="mt-2 text-sm leading-relaxed text-stone-800">
            {item.statement}
          </p>
          {item.verificationNotes && (
            <p className="mt-1 text-xs text-stone-500">
              {item.verificationNotes}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
