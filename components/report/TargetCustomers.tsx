import { Card } from "@/components/ui/Card";
import { ReportItemsList } from "@/components/report/ReportItemsList";
import type { BusinessResearchReport } from "@/types/report";
import type { SourceReference } from "@/types/research";

interface TargetCustomersProps {
  targetCustomers: BusinessResearchReport["targetCustomers"];
  sourceLookup: Record<string, SourceReference>;
}

export function TargetCustomers({
  targetCustomers,
  sourceLookup,
}: TargetCustomersProps) {
  return (
    <Card id="customers" title="C. Target Customers">
      <p className="mb-3 text-sm leading-relaxed text-stone-700">
        {targetCustomers.summary}
      </p>
      <ReportItemsList
        items={targetCustomers.segments}
        sourceLookup={sourceLookup}
      />
    </Card>
  );
}
