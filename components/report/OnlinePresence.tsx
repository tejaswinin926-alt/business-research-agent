import { CitationPills } from "@/components/report/CitationPills";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ReportItemsList } from "@/components/report/ReportItemsList";
import type { OnlinePresenceSummary } from "@/types/report";
import type { SourceReference } from "@/types/research";

interface OnlinePresenceProps {
  onlinePresence: OnlinePresenceSummary;
  sourceLookup: Record<string, SourceReference>;
}

export function OnlinePresence({
  onlinePresence,
  sourceLookup,
}: OnlinePresenceProps) {
  return (
    <Card
      id="online-presence"
      title="D. Online Presence"
      subtitle={onlinePresence.websiteStatus}
    >
      {onlinePresence.channelDetails && onlinePresence.channelDetails.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium text-stone-500">
            Observed Channels:
          </span>
          {onlinePresence.channelDetails.map((ch) => (
            <span
              key={ch.name}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs text-stone-800"
            >
              <span>{ch.name}</span>
              {ch.citationIds.length > 0 ? (
                <CitationPills
                  citationIds={ch.citationIds}
                  sourceLookup={sourceLookup}
                />
              ) : (
                <Badge variant={ch.verificationStatus}>
                  {ch.verificationStatus}
                </Badge>
              )}
            </span>
          ))}
        </div>
      ) : (
        onlinePresence.channels.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-stone-500">
              Observed Channels:
            </span>
            {onlinePresence.channels.map((channel) => (
              <Badge key={channel} variant="neutral">
                {channel}
              </Badge>
            ))}
          </div>
        )
      )}
      <ReportItemsList
        items={onlinePresence.findings}
        sourceLookup={sourceLookup}
      />
    </Card>
  );
}
