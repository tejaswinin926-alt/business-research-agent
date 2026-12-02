import type {
  EvidenceStrength,
  FactualClaim,
  SourceReference,
  VerificationStatus,
} from "./research";

export interface ReportSectionItem {
  statement: string;
  classification: "fact" | "inference";
  verificationStatus: VerificationStatus;
  citationIds: string[];
  verificationNotes?: string;
  evidenceStrength?: EvidenceStrength;
}

export interface EvidenceExcerptItem {
  id: string;
  sourceId: string;
  citationNumber: number;
  snippet: string;
}

export interface GrowthOpportunity {
  id: string;
  title: string;
  summary: string;
  rationale: string;
  expectedImpact: string;
  nextStep: string;
  classification: "recommendation";
  evidenceCitationIds: string[];
}

export interface UnverifiedClaimItem {
  claim: string;
  section: string;
  status: "partially_verified" | "contradicted" | "unverified";
  reason: string;
}

export interface OnlineChannelDetail {
  name: string;
  citationIds: string[];
  verificationStatus: VerificationStatus;
}

export interface OnlinePresenceSummary {
  websiteStatus: string;
  channels: string[];
  channelDetails?: OnlineChannelDetail[];
  findings: ReportSectionItem[];
}

export interface BusinessResearchReport {
  companyName: string;
  websiteUrl?: string;
  industryHint?: string;
  generatedAt: string;
  overview: {
    summary: string;
    keyFacts: ReportSectionItem[];
  };
  productsAndServices: {
    summary: string;
    offerings: ReportSectionItem[];
  };
  targetCustomers: {
    summary: string;
    segments: ReportSectionItem[];
  };
  onlinePresence: OnlinePresenceSummary;
  competitors: {
    summary: string;
    findings: ReportSectionItem[];
  };
  growthOpportunities: [
    GrowthOpportunity,
    GrowthOpportunity,
    GrowthOpportunity,
  ];
  verificationAndLimitations: {
    verifiedCount: number;
    partiallyVerifiedCount: number;
    contradictedCount: number;
    unverifiedCount: number;
    unverifiedClaims: UnverifiedClaimItem[];
    limitations: string[];
  };
  citations: SourceReference[];
  additionalSources?: SourceReference[];
  evidenceExcerpts?: EvidenceExcerptItem[];
  claims: FactualClaim[];
}
