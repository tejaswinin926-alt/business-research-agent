# Business Research Agent — Nexlevr Quest 1

An AI-powered Business Intelligence Research Agent built with Next.js (App Router), TypeScript, Tailwind CSS, Google Gemini (`@google/genai`), and Tavily Search (`@tavily/core`). Given a company name, it plans targeted search queries, retrieves public web evidence, verifies every factual claim against collected sources, and generates an evidence-backed one-page Business Research Brief.

---

## Project Preview

![Business Research Agent Dashboard](public/screenshots/dashboard-overview.png)
*Main Business Intelligence Brief Generator workspace with sidebar navigation, company research input form (`Company Name`, optional `Website URL`, optional `Industry Hint`), and server-side `/api/research` execution controls.*

![Six-Stage Agent Research Pipeline](public/screenshots/agent-pipeline.png)
*Synchronous six-stage agent execution tracker (`Research Planning`, `Public Web Search`, `Evidence Collection`, `Business Analysis`, `Claim & Citation Verification`, and `Report Generation`) alongside the brief preview area.*

---

## Problem Statement

General-purpose chatbots frequently hallucinate company metrics, invent partnerships, and cite non-existent URLs when asked to research a business. This application solves that by separating **query planning**, **live web retrieval**, **business analysis**, **deterministic citation verification**, and **report generation** into distinct server-side stages—explicitly flagging unverified or contradicted claims instead of guessing.

---

## Key Features

- **Multi-Stage Agentic Pipeline:** Sequential workflow (`Research Planner` → `Web Researcher` → `Evidence Normalization` → `Business Analyst` → `Verification Agent` → `Report Generator`).
- **Strict Citation Integrity:** Every retrieved URL comes from Tavily search results; fabricated or unknown `src-*` IDs are stripped, and claims without valid sources are automatically downgraded to `unverified`.
- **Fact vs. Inference vs. Recommendation Separation:** Clearly tags each statement and enforces **exactly three** actionable growth opportunities.
- **Verification Center:** Summarizes `verified`, `partially_verified`, `contradicted`, and `unverified` counts with interactive filter tabs, evidence strength (`strong`, `moderate`, `weak`, `none`), and explanations.
- **Enterprise SaaS Dashboard:** Responsive desktop/tablet/mobile layout with clickable `[n]` citation pills, Markdown (`.md`) download, and print-ready PDF layout.

---

## Architecture Overview

```text
business-research-agent/
├── app/
│   ├── api/research/route.ts   # Server-side GET/POST endpoint (validates env + Zod input)
│   ├── globals.css             # Warm neutral theme + @media print rules
│   ├── layout.tsx              # Root layout & metadata
│   └── page.tsx                # Renders ResearchDashboard
├── agents/
│   ├── research-planner.ts     # Generates & deduplicates targeted search queries
│   ├── web-researcher.ts       # Executes Tavily searches & normalizes URLs
│   ├── business-analyst.ts     # Synthesizes sections + 3 growth opportunities
│   ├── verification-agent.ts   # Cross-checks claims & enforces citation guardrails
│   └── report-generator.ts     # Builds structured brief, Markdown, and outputs/ file
├── components/
│   ├── dashboard/              # ResearchForm, ResearchProgress, ResearchDashboard
│   ├── report/                 # Overview, Products, Customers, Online Presence, Growth, Verification, Citations
│   └── ui/                     # Badge, Card
├── lib/
│   ├── citations.ts            # URL validation, deduplication, citation ID checks
│   ├── gemini.ts               # @google/genai wrapper with timeout & Zod schema parsing
│   ├── tavily.ts               # @tavily/core wrapper with snippet sanitization
│   ├── orchestrator.ts         # Sequential pipeline coordinator & progress events
│   └── validation.ts           # Zod schemas for server env & research input
├── types/                      # Shared TypeScript interfaces (research.ts, report.ts)
├── outputs/                    # Local Markdown brief archive (.gitkeep tracked)
└── tests/                      # Vitest unit & integration suites (phase3–phase8)
```

---

## Technology Stack

- **Frontend:** Next.js `16.4.6` (App Router), React `19.3.0`, TypeScript, Tailwind CSS `4.3.3`
- **AI SDK:** `@google/genai` (`^3.6.1`)
- **Web Search:** `@tavily/core` (`^1.1.0`)
- **Validation:** `zod` (`^4.6.7`)
- **Testing:** `vitest` (`^3.2.7`)

---

## AI Research Pipeline & Citation Verification

1. **Research Planning (`agents/research-planner.ts`):** Uses Gemini to generate 3–8 non-redundant queries across company overview, products, customers, online presence, and growth/competitors.
2. **Web Research (`agents/web-researcher.ts`):** Queries Tavily, strips tracking parameters (`utm_*`), deduplicates URLs, and assigns stable `src-1`, `src-2`, … IDs.
3. **Evidence Collection (`lib/citations.ts`):** Rejects non-`http(s)` URLs, normalizes snippets, and removes duplicate evidence per source.
4. **Business Analysis (`agents/business-analyst.ts`):** Wraps snippets in `<untrusted_web_evidence>` delimiters, distinguishes `fact` vs `inference`, and outputs **exactly 3** growth opportunities.
5. **Verification Agent (`agents/verification-agent.ts`):** Evaluates each claim as `verified`, `partially_verified`, `contradicted`, or `unverified`. Deterministic post-checks strip any fabricated source IDs and downgrade any claim with zero valid retrieved sources to `unverified`.
6. **Report Generation (`agents/report-generator.ts`):** Produces the structured `BusinessResearchReport` and Markdown brief.

---

## Installation & Environment Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   Set the following server-side variables in `.env.local` (never commit `.env.local`):
   - `GEMINI_API_KEY` — Your Google Gemini API key (required)
   - `TAVILY_API_KEY` — Your Tavily Search API key (required)
   - `GEMINI_MODEL` — Optional primary model override (defaults to `gemini-3.8-flash`)
   - `GEMINI_FALLBACK_MODEL` — Optional fallback model override (defaults to `gemini-3.5-flash-lite`; set to `none` to disable)

3. **Run locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## API Documentation

### `GET /api/research`
Health check returning `{ "status": "ok", "endpoint": "/api/research", "method": "POST" }`.

### `POST /api/research`
Runs the full multi-stage research, verification, and report-generation pipeline.

**Request Body:**
```json
{
  "companyName": "Stripe",
  "websiteUrl": "https://stripe.com",
  "industryHint": "Fintech"
}
```

**Success Response (`200 OK`):**
Returns `{ success: true, report, markdown, progress, savedPath }`.

**Error Responses:**
- `400 Bad Request` — Invalid JSON (`INVALID_JSON`) or invalid fields (`VALIDATION_ERROR`).
- `502 Bad Gateway` — Upstream Gemini/Tavily/orchestration failure (`ORCHESTRATION_FAILED` / `UPSTREAM_SERVICE_ERROR`).
- `503 Service Unavailable` — Missing or placeholder API credentials (`MISSING_CREDENTIALS`).

---

## Testing Instructions

All automated tests use mocked Gemini and Tavily clients and do **not** require live API keys:

```bash
npm run lint    # ESLint checks
npm test        # Runs all Vitest suites across tests/ (14 files, 89 tests)
npm run build   # Production build (next build --webpack)
```

---

## Vercel Deployment Instructions

1. **Push the standalone `business-research-agent` repository to GitHub.**
2. **Import the repository in Vercel** (Framework Preset: **Next.js**).
3. **Configure Environment Variables** in Vercel Project Settings:
   - `GEMINI_API_KEY`
   - `TAVILY_API_KEY`
   - `GEMINI_MODEL` (optional, defaults to `gemini-3.8-flash`)
   - `GEMINI_FALLBACK_MODEL` (optional, defaults to `gemini-3.5-flash-lite`)
4. **Deploy:** Vercel will run `npm run build` (`next build --webpack`) and apply `vercel.json` (`maxDuration: 60` on `app/api/research/route.ts`).

---

## Known Limitations & Future Improvements

- **Mocked vs. Live Test Coverage:** Automated tests (`89/89` across `14` test files) use mocked Gemini and Tavily clients; live end-to-end runs require configuring `.env.local` with real keys and are subject to upstream Gemini quota/availability.
- **Synchronous Request Duration:** `POST /api/research` runs all stages in a single request (`maxDuration = 60` in `vercel.json`). On Vercel Hobby plans or slow multi-query searches, switching to streaming (SSE) or background job queues is recommended for production scale.
- **Read-Only Serverless Filesystem:** `saveReportToOutputs()` skips disk writes gracefully on Vercel; users export briefs via the browser's Markdown download or Print/PDF buttons.
- **Public Endpoint Rate Limiting:** No authentication or IP rate limiting is included in this version; add Vercel WAF or Upstash rate limiting before exposing to public traffic.
