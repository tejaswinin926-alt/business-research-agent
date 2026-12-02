import { Card } from "@/components/ui/Card";
import { ReportItemsList } from "@/components/report/ReportItemsList";
import type { BusinessResearchReport } from "@/types/report";
import type { SourceReference } from "@/types/research";

interface CompanyOverviewProps {
  report: BusinessResearchReport;
  sourceLookup: Record<string, SourceReference>;
}

export function CompanyOverview({
  report,
  sourceLookup,
}: CompanyOverviewProps) {
  return (
    <Card
      id="overview"
      title="A. Company Overview & Competitive Landscape"
      subtitle={`Generated ${new Date(report.generatedAt).toLocaleString()}`}
    >
      <div className="space-y-5">
        <div>
          <p className="text-sm leading-relaxed text-stone-700">
            {report.overview.summary}
          </p>
          <div className="mt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
              Key Facts
            </h3>
            <ReportItemsList
              items={report.overview.keyFacts}
              sourceLookup={sourceLookup}
            />
          </div>
        </div>

        <div className="border-t border-[#F0EFEA] pt-4">
          <h3 className="text-sm font-semibold text-stone-900">
            Competitive Landscape
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-stone-700">
            {report.competitors.summary}
          </p>
          <div className="mt-3">
            <ReportItemsList
              items={report.competitors.findings}
              sourceLookup={sourceLookup}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}
