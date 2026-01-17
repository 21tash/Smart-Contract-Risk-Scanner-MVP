// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface RiskFinding {
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: string;
  title: string;
  description: string;
  code_snippet?: string;
  line_number?: number;
  confidence: number; // 0.0 - 1.0
  detectionMethod: 'AST' | 'REGEX' | 'HYBRID';
  astMetadata?: {
    type: 'AST';
    nodeType: string;
    functionName?: string;
    lineNumber: number;
  };
}

export interface CategoryScore {
  category: string;
  score: number;
  findingCount: number;
  maxPossibleScore: number;
}

export interface RiskScoreBreakdown {
  totalScore: number; // Final normalized score (0-100)
  baseScore: number; // Base score from individual findings
  synergyScore: number; // Bonus points from dangerous combinations
  categoryBreakdown: CategoryScore[];
  synergies: {
    mintWithdrawCombo: number; // +10 risk
    mintFeeCombo: number; // +5 risk
    blacklistPauseCombo: number; // +5 risk
    ownerMintWithdrawCombo: number; // Auto-elevate to HIGH_RISK
    sameCategoryMultiple: number; // Multiple findings in same category
    ownerPrivilege: number; // Owner with high-risk capabilities
    proxyOwnerCombo: number; // Proxy + owner
  };
  explanation: string;
}

/**
 * Verdict levels based on risk score thresholds:
 * - LOW_RISK (0-20): Minimal risk indicators
 * - ELEVATED_RISK (21-50): Moderate risk factors present
 * - HIGH_RISK (51-80): Significant risk factors requiring caution
 * - CRITICAL_RISK (81-100): Severe risk indicators, potential rug-pull
 */
export type Verdict = 'LOW_RISK' | 'ELEVATED_RISK' | 'HIGH_RISK' | 'CRITICAL_RISK';

export interface ScanResult {
  contract_address?: string;
  contract_name?: string;
  risk_score: number; // 0-100 (normalized)
  verdict: Verdict;
  findings: RiskFinding[];
  summary: string;
  timestamp: string;
  scoreBreakdown?: RiskScoreBreakdown; // Advanced scoring details
}

export interface RiskPattern {
  pattern: RegExp;
  severity: RiskFinding['severity'];
  category: string;
  title: string;
  description: string;
}

// ============================================================================
// CONTRACT COMPARISON TYPES
// ============================================================================

export interface ContractFeature {
  type: 'function' | 'modifier' | 'variable' | 'event';
  name: string;
  category: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
}

export interface ContractComparison {
  similarityScore: number; // 0-100
  extraRiskyFeatures: string[];
  missingSafetyFeatures: string[];
  comparisonSummary: string;
  targetFeatures: ContractFeature[];
  referenceFeatures: ContractFeature[];
  riskDelta: number; // Difference in risk scores
}
