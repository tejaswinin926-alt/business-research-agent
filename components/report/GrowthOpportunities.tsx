import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CitationPills } from "@/components/report/CitationPills";
import type { BusinessResearchReport } from "@/types/report";
import type { SourceReference } from "@/types/research";

interface GrowthOpportunitiesProps {
  opportunities: BusinessResearchReport["growthOpportunities"];
  sourceLookup: Record<string, SourceReference>;
}

export function GrowthOpportunities({
  opportunities,
  sourceLookup,
}: GrowthOpportunitiesProps) {
  return (
    <Card
      id="growth-opportunities"
      title="E. Three Actionable Growth Opportunities"
      subtitle="Evidence-informed strategic recommendations (strictly limited to 3 priorities)."
    >
      <div className="grid gap-4 lg:grid-cols-3">
        {opportunities.map((opp, index) => (
          <article
            key={opp.id}
            className="flex flex-col justify-between rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-orange-700">
                  OPPORTUNITY 0{index + 1}
                </span>
                <Badge variant="recommendation">Recommendation</Badge>
              </div>
              <h3 className="mt-2 text-sm font-semibold text-stone-900">
                {opp.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-700">
                {opp.summary}
              </p>

              <dl className="mt-3 space-y-2 border-t border-[#E5E4DF] pt-3 text-xs">
                <div>
                  <dt className="font-semibold text-stone-700">Rationale</dt>
                  <dd className="mt-0.5 text-stone-600">{opp.rationale}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-stone-700">
                    Expected Impact
                  </dt>
                  <dd className="mt-0.5 text-stone-600">
                    {opp.expectedImpact}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-stone-700">Next Step</dt>
                  <dd className="mt-0.5 text-stone-600">{opp.nextStep}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E4DF] pt-2.5">
              <span className="text-[11px] font-medium text-stone-500">
                Supporting Evidence
              </span>
              <CitationPills
                citationIds={opp.evidenceCitationIds}
                sourceLookup={sourceLookup}
              />
            </div>
          </article>
        ))}
      </div>
    </Card>
  );
}
