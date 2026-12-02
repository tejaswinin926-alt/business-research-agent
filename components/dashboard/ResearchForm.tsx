"use client";

import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/Card";
import type { ResearchInput } from "@/types/research";

interface ResearchFormProps {
  isLoading: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  onSubmit: (input: ResearchInput) => Promise<void>;
}

export function ResearchForm({
  isLoading,
  errorMessage,
  errorCode,
  onSubmit,
}: ResearchFormProps) {
  const [companyName, setCompanyName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [industryHint, setIndustryHint] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClientError(null);

    const trimmedName = companyName.trim();
    if (trimmedName.length < 2) {
      setClientError("Please enter a company name (at least 2 characters).");
      return;
    }

    const trimmedUrl = websiteUrl.trim();
    if (trimmedUrl) {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          setClientError("Website URL must start with http:// or https://.");
          return;
        }
      } catch {
        setClientError("Please enter a valid website URL (e.g. https://stripe.com).");
        return;
      }
    }

    await onSubmit({
      companyName: trimmedName,
      websiteUrl: trimmedUrl || undefined,
      industryHint: industryHint.trim() || undefined,
    });
  }

  const displayedError = clientError || errorMessage;

  return (
    <Card
      id="workspace"
      title="Research Workspace"
      subtitle="Enter a company name to run real-time public web search, claim verification, and brief generation."
      className="no-print"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="companyName"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-600"
            >
              Company Name <span className="text-orange-600">*</span>
            </label>
            <input
              id="companyName"
              name="companyName"
              type="text"
              required
              disabled={isLoading}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g., Linear, Stripe, Notion"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:cursor-not-allowed disabled:bg-stone-100"
            />
          </div>

          <div>
            <label
              htmlFor="websiteUrl"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-600"
            >
              Website URL <span className="text-stone-400">(optional)</span>
            </label>
            <input
              id="websiteUrl"
              name="websiteUrl"
              type="url"
              disabled={isLoading}
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:cursor-not-allowed disabled:bg-stone-100"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="industryHint"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-600"
            >
              Industry Hint <span className="text-stone-400">(optional)</span>
            </label>
            <input
              id="industryHint"
              name="industryHint"
              type="text"
              disabled={isLoading}
              value={industryHint}
              onChange={(e) => setIndustryHint(e.target.value)}
              placeholder="e.g., Developer Tools, Fintech"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:cursor-not-allowed disabled:bg-stone-100"
            />
          </div>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <p className="font-medium">
              {errorCode === "MISSING_CREDENTIALS"
                ? "Server API credentials are not configured"
                : "Research request could not be completed"}
            </p>
            <p className="mt-0.5 text-xs text-rose-700">{displayedError}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-stone-500">
            Executes server-side via <code className="font-mono">POST /api/research</code>. API keys remain protected on the server.
          </p>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500/30 disabled:cursor-not-allowed disabled:bg-orange-400"
          >
            {isLoading ? "Running Research Pipeline..." : "Generate Research Brief"}
          </button>
        </div>
      </form>
    </Card>
  );
}
