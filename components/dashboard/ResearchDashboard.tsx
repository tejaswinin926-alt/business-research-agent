"use client";

import { useMemo, useState } from "react";
import { ResearchForm } from "@/components/dashboard/ResearchForm";
import { ResearchProgress } from "@/components/dashboard/ResearchProgress";
import { Citations } from "@/components/report/Citations";
import { CompanyOverview } from "@/components/report/CompanyOverview";
import { GrowthOpportunities } from "@/components/report/GrowthOpportunities";
import { OnlinePresence } from "@/components/report/OnlinePresence";
import { ProductsServices } from "@/components/report/ProductsServices";
import { TargetCustomers } from "@/components/report/TargetCustomers";
import { UnverifiedClaims } from "@/components/report/UnverifiedClaims";
import { Badge } from "@/components/ui/Badge";
import type { BusinessResearchReport } from "@/types/report";
import type {
  ResearchInput,
  ResearchProgressEvent,
  ResearchStage,
  SourceReference,
} from "@/types/research";

interface ApiResearchResponse {
  success: boolean;
  report?: BusinessResearchReport;
  markdown?: string;
  progress?: ResearchProgressEvent[];
  savedPath?: string | null;
  error?: string;
  code?: string;
  stage?: ResearchStage;
}

const REPORT_NAV_ITEMS = [
  { href: "#overview", label: "A. Company Overview" },
  { href: "#products", label: "B. Products & Services" },
  { href: "#customers", label: "C. Target Customers" },
  { href: "#online-presence", label: "D. Online Presence" },
  { href: "#growth-opportunities", label: "E. Growth Opportunities" },
  { href: "#verification-center", label: "F. Verification Center" },
  { href: "#citations", label: "G. Sources & Citations" },
];

export function ResearchDashboard() {
  const [isLoading, setIsLoading] = useState(false);
  const [report, setReport] = useState<BusinessResearchReport | null>(null);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [progress, setProgress] = useState<ResearchProgressEvent[]>([]);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [failedStage, setFailedStage] = useState<ResearchStage | null>(null);

  const sourceLookup = useMemo(() => {
    const map: Record<string, SourceReference> = {};
    if (report) {
      for (const src of report.citations) {
        map[src.id] = src;
      }
    }
    return map;
  }, [report]);

  async function handleRunResearch(input: ResearchInput) {
    if (isLoading) {
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    setErrorCode(null);
    setFailedStage(null);
    setProgress([]);

    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      let payload: ApiResearchResponse;
      try {
        payload = (await response.json()) as ApiResearchResponse;
      } catch {
        throw new Error("Server returned an unreadable response.");
      }

      if (!response.ok || !payload.success || !payload.report) {
        setErrorCode(payload.code ?? null);
        setFailedStage(payload.stage ?? null);
        setErrorMessage(
          payload.error || `Request failed with status ${response.status}.`
        );
        return;
      }

      if (
        !Array.isArray(payload.report.growthOpportunities) ||
        payload.report.growthOpportunities.length !== 3
      ) {
        setErrorMessage(
          "Received an incomplete report from the server (expected 3 growth opportunities)."
        );
        return;
      }

      setReport(payload.report);
      setMarkdown(payload.markdown ?? null);
      setProgress(payload.progress ?? []);
      setSavedPath(payload.savedPath ?? null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Network error while contacting /api/research."
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleDownloadMarkdown() {
    if (!report || !markdown) {
      return;
    }
    const slug =
      report.companyName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "company";
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}-research-brief.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handlePrintReport() {
    window.print();
  }

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-stone-900">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        {/* Sidebar Navigation */}
        <aside className="no-print border-b border-[#E5E4DF] bg-white px-5 py-5 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between lg:block">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-xs font-bold text-white">
                  BR
                </span>
                <span className="text-sm font-semibold tracking-tight text-stone-900">
                  Business Research
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Nexlevr Quest 1 • Evidence-Backed BI
              </p>
            </div>
            <Badge variant="accent" className="lg:mt-3">
              Gemini + Tavily
            </Badge>
          </div>

          <nav aria-label="Dashboard sections" className="mt-5 space-y-1">
            <a
              href="#workspace"
              className="block rounded-lg px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              Research Workspace
            </a>
            <a
              href="#pipeline"
              className="block rounded-lg px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              Agent Pipeline
            </a>

            {report && (
              <div className="mt-4 border-t border-[#F0EFEA] pt-3">
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Brief Sections
                </p>
                {REPORT_NAV_ITEMS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="block rounded-lg px-3 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-orange-50 hover:text-orange-700"
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            )}
          </nav>

          {report && (
            <div className="mt-6 hidden rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs lg:block">
              <p className="font-semibold text-stone-900">Active Brief</p>
              <p className="mt-0.5 truncate text-stone-600">
                {report.companyName}
              </p>
              <p className="mt-1 text-[11px] text-stone-500">
                {report.citations.length} sources •{" "}
                {report.verificationAndLimitations.verifiedCount} verified claims
              </p>
            </div>
          )}
        </aside>

        {/* Main Content */}
        <main className="print-container flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {/* Top Bar */}
          <header className="no-print mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl">
                Business Intelligence Brief Generator
              </h1>
              <p className="mt-1 text-sm text-stone-600">
                Multi-stage agentic research with strict citation verification and explicit unverified-claim flagging.
              </p>
            </div>

            {report && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  disabled={!markdown}
                  className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Download Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-stone-800"
                >
                  Print / Save PDF
                </button>
              </div>
            )}
          </header>

          <div className="space-y-6">
            <ResearchForm
              isLoading={isLoading}
              errorMessage={errorMessage}
              errorCode={errorCode}
              onSubmit={handleRunResearch}
            />

            <ResearchProgress
              isLoading={isLoading}
              progress={progress}
              failedStage={failedStage}
              errorMessage={errorMessage}
            />

            {/* Empty State */}
            {!report && !isLoading && (
              <section className="no-print rounded-xl border border-dashed border-stone-300 bg-white/70 p-8 text-center">
                <h2 className="text-base font-semibold text-stone-900">
                  No Research Brief Generated Yet
                </h2>
                <p className="mx-auto mt-1.5 max-w-xl text-sm text-stone-600">
                  Enter a company name above and click{" "}
                  <span className="font-medium text-stone-800">
                    Generate Research Brief
                  </span>{" "}
                  to run live Tavily web search, Gemini business analysis, and claim verification.
                </p>
              </section>
            )}

            {/* Loading State */}
            {isLoading && (
              <section
                aria-live="polite"
                className="no-print rounded-xl border border-orange-200 bg-orange-50/70 p-6"
              >
                <p className="text-sm font-semibold text-orange-900">
                  Executing multi-stage research pipeline on the server...
                </p>
                <p className="mt-1 text-xs text-orange-800">
                  Planning queries, searching public web sources via Tavily, analyzing evidence, and verifying claims. This typically takes 15–35 seconds depending on search depth.
                </p>
              </section>
            )}

            {/* Generated One-Page Business Research Brief */}
            {report && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#E5E4DF] bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-orange-700">
                        One-Page Business Research Brief
                      </p>
                      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900">
                        {report.companyName}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        {report.websiteUrl && (
                          <a
                            href={report.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-orange-700 hover:underline"
                          >
                            {report.websiteUrl}
                          </a>
                        )}
                        {report.industryHint && (
                          <span>Industry: {report.industryHint}</span>
                        )}
                        {savedPath && (
                          <span className="no-print font-mono text-[11px] text-stone-400">
                            Saved: {savedPath}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge variant="verified">
                      {report.citations.length} Verified Sources
                    </Badge>
                  </div>
                </div>

                <CompanyOverview report={report} sourceLookup={sourceLookup} />
                <ProductsServices
                  productsAndServices={report.productsAndServices}
                  sourceLookup={sourceLookup}
                />
                <TargetCustomers
                  targetCustomers={report.targetCustomers}
                  sourceLookup={sourceLookup}
                />
                <OnlinePresence
                  onlinePresence={report.onlinePresence}
                  sourceLookup={sourceLookup}
                />
                <GrowthOpportunities
                  opportunities={report.growthOpportunities}
                  sourceLookup={sourceLookup}
                />
                <UnverifiedClaims
                  verificationAndLimitations={report.verificationAndLimitations}
                  claims={report.claims}
                  sourceLookup={sourceLookup}
                />
                <Citations citations={report.citations} />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
