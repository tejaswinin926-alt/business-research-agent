"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CitationPills } from "@/components/report/CitationPills";
import type { BusinessResearchReport } from "@/types/report";
import type {
  FactualClaim,
  SourceReference,
  VerificationStatus,
} from "@/types/research";

type FilterOption = "all" | VerificationStatus;

const STATUS_LABELS: Record<VerificationStatus, string> = {
  verified: "Verified",
  partially_verified: "Partially Verified",
  contradicted: "Contradicted",
  unverified: "Unverified",
};

interface UnverifiedClaimsProps {
  verificationAndLimitations: BusinessResearchReport["verificationAndLimitations"];
  claims: FactualClaim[];
  sourceLookup: Record<string, SourceReference>;
}

export function UnverifiedClaims({
  verificationAndLimitations,
  claims,
  sourceLookup,
}: UnverifiedClaimsProps) {
  const [filter, setFilter] = useState<FilterOption>("all");

  const filteredClaims =
    filter === "all"
      ? claims
      : claims.filter((c) => c.verificationStatus === filter);

  const filterButtons: Array<{ key: FilterOption; label: string; count: number }> = [
    { key: "all", label: "All Claims", count: claims.length },
    {
      key: "verified",
      label: "Verified",
      count: verificationAndLimitations.verifiedCount,
    },
    {
      key: "partially_verified",
      label: "Partially Verified",
      count: verificationAndLimitations.partiallyVerifiedCount,
    },
    {
      key: "contradicted",
      label: "Contradicted",
      count: verificationAndLimitations.contradictedCount,
    },
    {
      key: "unverified",
      label: "Unverified",
      count: verificationAndLimitations.unverifiedCount,
    },
  ];

  return (
    <Card
      id="verification-center"
      title="F. Verification Center & Limitations"
      subtitle="Audit of every claim against retrieved public sources. Unsupported or contradicted claims are flagged explicitly."
    >
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="text-xs font-medium text-emerald-800">Verified</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-900">
            {verificationAndLimitations.verifiedCount}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
          <p className="text-xs font-medium text-amber-800">
            Partially Verified
          </p>
          <p className="mt-1 text-2xl font-semibold text-amber-900">
            {verificationAndLimitations.partiallyVerifiedCount}
          </p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3">
          <p className="text-xs font-medium text-rose-800">Contradicted</p>
          <p className="mt-1 text-2xl font-semibold text-rose-900">
            {verificationAndLimitations.contradictedCount}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-700">Unverified</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            {verificationAndLimitations.unverifiedCount}
          </p>
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap gap-1.5">
        {filterButtons.map((btn) => {
          const isActive = filter === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => setFilter(btn.key)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? "border-orange-600 bg-orange-600 text-white"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {btn.label} ({btn.count})
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        {filteredClaims.length === 0 ? (
          <p className="text-sm italic text-stone-500">
            No claims match the selected filter.
          </p>
        ) : (
          filteredClaims.map((claim) => (
            <div
              key={claim.id}
              className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={claim.verificationStatus}>
                    {STATUS_LABELS[claim.verificationStatus]}
                  </Badge>
                  <Badge variant={claim.classification}>
                    {claim.classification}
                  </Badge>
                  <Badge variant="neutral">
                    strength: {claim.evidenceStrength}
                  </Badge>
                  <span className="font-mono text-[11px] uppercase text-stone-500">
                    {claim.section}
                  </span>
                </div>
                <CitationPills
                  citationIds={claim.citationIds}
                  sourceLookup={sourceLookup}
                />
              </div>

              <p className="mt-2 text-sm font-medium text-stone-900">
                {claim.statement}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                {claim.verificationNotes}
              </p>
            </div>
          ))
        )}
      </div>

      {verificationAndLimitations.limitations.length > 0 && (
        <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Research Limitations & Information Gaps
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-900">
            {verificationAndLimitations.limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
