export type EvidenceCategory =
  | "overview"
  | "products"
  | "customers"
  | "online_presence"
  | "growth"
  | "general";

export type ResearchStage =
  | "planning"
  | "searching"
  | "collecting_evidence"
  | "analyzing"
  | "verifying"
  | "generating_report"
  | "completed"
  | "failed";

export interface ResearchInput {
  companyName: string;
  websiteUrl?: string;
  industryHint?: string;
}

export interface PlannedSearchQuery {
  id: string;
  query: string;
  category: EvidenceCategory;
  rationale: string;
}

export type SourceTier = "primary" | "reputable_secondary" | "weak_secondary";

export interface ResearchPlan {
  companyName: string;
  normalizedCompanyName: string;
  officialDomain?: string;
  queries: PlannedSearchQuery[];
}

export interface SourceReference {
  id: string;
  citationNumber: number;
  title: string;
  url: string;
  domain: string;
  sourceTier?: SourceTier;
  publishedDate?: string;
  retrievedAt?: string;
  score?: number;
}

export interface ResearchEvidence {
  id: string;
  sourceId: string;
  citationNumber: number;
  url: string;
  title: string;
  domain: string;
  snippet: string;
  category: EvidenceCategory;
  query: string;
  sourceTier?: SourceTier;
  publishedDate?: string;
  retrievedAt?: string;
  score?: number;
}

export type ClaimClassification = "fact" | "inference" | "recommendation";

export type VerificationStatus =
  | "verified"
  | "partially_verified"
  | "contradicted"
  | "unverified";

export type EvidenceStrength = "strong" | "moderate" | "weak" | "none";

export interface AssertionVerificationDetail {
  assertion: string;
  status: VerificationStatus;
  citationIds: string[];
}

export interface FactualClaim {
  id: string;
  section:
    | "overview"
    | "products"
    | "customers"
    | "online_presence"
    | "competitors"
    | "growth";
  statement: string;
  classification: ClaimClassification;
  verificationStatus: VerificationStatus;
  citationIds: string[];
  verificationNotes: string;
  evidenceStrength: EvidenceStrength;
  rejectedCitationIds?: string[];
  assertionDetails?: AssertionVerificationDetail[];
}

export interface ResearchProgressEvent {
  stage: ResearchStage;
  message: string;
  timestamp: string;
}

export interface WebResearchResult {
  sources: SourceReference[];
  evidence: ResearchEvidence[];
  failedQueries: Array<{ query: string; reason: string }>;
}

export interface AnalyzedFinding {
  statement: string;
  classification: "fact" | "inference";
  citationIds: string[];
  evidenceGap?: string;
}

export interface AnalyzedGrowthOpportunity {
  id: string;
  title: string;
  summary: string;
  rationale: string;
  expectedImpact: string;
  nextStep: string;
  classification: "recommendation";
  evidenceCitationIds: string[];
}

export interface BusinessAnalysisResult {
  companyName: string;
  overview: {
    summary: string;
    findings: AnalyzedFinding[];
  };
  productsAndServices: {
    summary: string;
    findings: AnalyzedFinding[];
  };
  targetCustomers: {
    summary: string;
    findings: AnalyzedFinding[];
  };
  onlinePresence: {
    websiteStatus: string;
    channels: string[];
    findings: AnalyzedFinding[];
  };
  competitors: {
    summary: string;
    findings: AnalyzedFinding[];
  };
  growthOpportunities: [
    AnalyzedGrowthOpportunity,
    AnalyzedGrowthOpportunity,
    AnalyzedGrowthOpportunity,
  ];
  evidenceGaps: string[];
}

export interface UnverifiedClaimWarning {
  id: string;
  section: FactualClaim["section"];
  statement: string;
  status: "partially_verified" | "contradicted" | "unverified";
  reason: string;
}

export interface VerificationResult {
  claims: FactualClaim[];
  summary: {
    verifiedCount: number;
    partiallyVerifiedCount: number;
    contradictedCount: number;
    unverifiedCount: number;
  };
  unverifiedClaims: UnverifiedClaimWarning[];
  limitations: string[];
}

export interface OrchestrationResult {
  input: ResearchInput;
  plan: ResearchPlan;
  research: WebResearchResult;
  analysis: BusinessAnalysisResult;
  verification: VerificationResult;
  progress: ResearchProgressEvent[];
}
