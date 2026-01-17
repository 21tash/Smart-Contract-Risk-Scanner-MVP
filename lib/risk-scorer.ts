// ============================================================================
// ADVANCED RISK SCORING ENGINE
// ============================================================================
// Implements weighted + contextual scoring with combination (synergy) bonuses
// Normalizes final score to 0-100 range
// ============================================================================

import { RiskFinding, RiskScoreBreakdown, CategoryScore, Verdict } from '@/types';

/**
 * Base severity weights for individual findings
 * These represent the base risk contribution before any multipliers
 */
const SEVERITY_WEIGHTS = {
  CRITICAL: 35,
  HIGH: 20,
  MEDIUM: 10,
  LOW: 5
} as const;

/**
 * Combination (Synergy) Risk Bonuses
 * These are flat bonuses added when dangerous patterns appear together
 */
const SYNERGY_BONUSES = {
  MINT_WITHDRAW: 10,        // mint + withdraw → +10 risk (fund extraction risk)
  MINT_FEE: 5,              // mint + fee manipulation → +5 risk
  BLACKLIST_PAUSE: 5,       // blacklist + pause → +5 risk (transfer control)
  SAME_CATEGORY_MULTIPLE: 2  // Per additional finding in same category
} as const;

/**
 * Verdict thresholds (normalized to 0-100)
 */
const VERDICT_THRESHOLDS = {
  CRITICAL_RISK: 81,   // 81-100
  HIGH_RISK: 51,       // 51-80
  ELEVATED_RISK: 21,   // 21-50
  LOW_RISK: 0          // 0-20
} as const;

/**
 * Groups findings by category
 */
function groupByCategory(findings: RiskFinding[]): Map<string, RiskFinding[]> {
  const grouped = new Map<string, RiskFinding[]>();
  
  findings.forEach(finding => {
    const category = finding.category;
    if (!grouped.has(category)) {
      grouped.set(category, []);
    }
    grouped.get(category)!.push(finding);
  });
  
  return grouped;
}

/**
 * Calculates base score from findings (weight × confidence)
 * This is the sum of all individual finding contributions
 */
function calculateBaseScore(findings: RiskFinding[]): number {
  let baseScore = 0;
  
  findings.forEach(finding => {
    const weight = SEVERITY_WEIGHTS[finding.severity];
    const confidence = finding.confidence || 1.0;
    baseScore += weight * confidence;
  });
  
  return baseScore;
}

/**
 * Detects if contract has selfdestruct capability
 * If present, automatically elevates verdict to CRITICAL_RISK
 */
function hasSelfDestruct(findings: RiskFinding[]): boolean {
  return findings.some(f => 
    f.category === 'Critical' || 
    f.title.toLowerCase().includes('selfdestruct') ||
    f.title.toLowerCase().includes('suicide')
  );
}

/**
 * Calculates combination (synergy) risk bonuses
 * These are flat bonuses for dangerous pattern combinations
 */
function calculateSynergies(findings: RiskFinding[]): {
  mintWithdrawCombo: number;
  mintFeeCombo: number;
  blacklistPauseCombo: number;
  ownerMintWithdrawCombo: number;
  sameCategoryMultiple: number;
  ownerPrivilege: number;
  proxyOwnerCombo: number;
  totalSynergy: number;
} {
  const synergies = {
    mintWithdrawCombo: 0,
    mintFeeCombo: 0,
    blacklistPauseCombo: 0,
    ownerMintWithdrawCombo: 0,
    sameCategoryMultiple: 0,
    ownerPrivilege: 0,
    proxyOwnerCombo: 0,
    totalSynergy: 0
  };

  // Check for mint function
  const hasMint = findings.some(f => 
    f.category === 'Supply Control' || 
    f.title.toLowerCase().includes('mint')
  );

  // Check for withdraw function
  const hasWithdraw = findings.some(f => 
    f.category === 'Funds Control' || 
    f.title.toLowerCase().includes('withdraw') ||
    f.title.toLowerCase().includes('emergency')
  );

  // Check for fee manipulation
  const hasFeeManipulation = findings.some(f => 
    f.category === 'Fee Manipulation' ||
    f.title.toLowerCase().includes('fee') ||
    f.title.toLowerCase().includes('tax')
  );

  // Check for blacklist
  const hasBlacklist = findings.some(f => 
    f.category === 'Transfer Restrictions' ||
    f.title.toLowerCase().includes('blacklist')
  );

  // Check for pause
  const hasPause = findings.some(f => 
    f.category === 'Transfer Restrictions' ||
    f.title.toLowerCase().includes('pause')
  );

  // Check for high-risk owner privileges (MEDIUM+ severity)
  const hasHighRiskOwner = findings.some(f => {
    const isOwnerRelated = f.category === 'Ownership' || 
                          f.title.toLowerCase().includes('owner');
    const isHighRisk = f.severity === 'MEDIUM' || f.severity === 'HIGH' || f.severity === 'CRITICAL';
    return isOwnerRelated && isHighRisk;
  });

  // Check for proxy/upgradeability
  const hasProxy = findings.some(f => 
    f.category === 'Upgradeability' || 
    f.title.toLowerCase().includes('proxy') ||
    f.title.toLowerCase().includes('upgradeable')
  );

  // SYNERGY 1: mint + withdraw → +10 risk
  // This combination significantly increases risk of fund extraction
  if (hasMint && hasWithdraw) {
    synergies.mintWithdrawCombo = SYNERGY_BONUSES.MINT_WITHDRAW;
  }

  // SYNERGY 2: mint + fee manipulation → +5 risk
  // Owner can mint tokens and extract value via fees
  if (hasMint && hasFeeManipulation) {
    synergies.mintFeeCombo = SYNERGY_BONUSES.MINT_FEE;
  }

  // SYNERGY 3: blacklist + pause → +5 risk
  // Complete transfer control mechanism
  if (hasBlacklist && hasPause) {
    synergies.blacklistPauseCombo = SYNERGY_BONUSES.BLACKLIST_PAUSE;
  }

  // SYNERGY 4: owner + mint + withdraw → auto elevate to HIGH_RISK
  // This is the most dangerous combination - owner can mint, extract, and control
  if (hasHighRiskOwner && hasMint && hasWithdraw) {
    synergies.ownerMintWithdrawCombo = 20; // Large bonus to push into HIGH_RISK
  }

  // SYNERGY 5: Multiple findings in same category
  // Indicates concentrated risk in specific area
  const categoryGroups = groupByCategory(findings);
  categoryGroups.forEach((categoryFindings) => {
    if (categoryFindings.length > 1) {
      // +2 per additional finding beyond first
      synergies.sameCategoryMultiple += (categoryFindings.length - 1) * SYNERGY_BONUSES.SAME_CATEGORY_MULTIPLE;
    }
  });

  // SYNERGY 6: Owner privilege concentration (only if high-risk)
  // Owner with dangerous capabilities gets multiplier
  if (hasHighRiskOwner) {
    const baseScore = calculateBaseScore(findings);
    synergies.ownerPrivilege = baseScore * 0.10; // 10% multiplier
  }

  // SYNERGY 7: Proxy + Owner combo
  // Upgradeable contract with owner control is extremely dangerous
  if (hasProxy && hasHighRiskOwner) {
    const baseScore = calculateBaseScore(findings);
    synergies.proxyOwnerCombo = baseScore * 0.15; // 15% multiplier
  }

  // Calculate total synergy score
  synergies.totalSynergy = 
    synergies.mintWithdrawCombo +
    synergies.mintFeeCombo +
    synergies.blacklistPauseCombo +
    synergies.ownerMintWithdrawCombo +
    synergies.sameCategoryMultiple +
    synergies.ownerPrivilege +
    synergies.proxyOwnerCombo;

  return synergies;
}

/**
 * Determines verdict based on risk score and critical findings
 * Special handling: selfdestruct → CRITICAL_RISK, owner+mint+withdraw → HIGH_RISK
 */
export function determineVerdict(riskScore: number, findings: RiskFinding[]): Verdict {
  // Auto-elevate to CRITICAL_RISK if selfdestruct present
  if (hasSelfDestruct(findings)) {
    return 'CRITICAL_RISK';
  }

  // Auto-elevate to HIGH_RISK if owner + mint + withdraw combo
  const hasMint = findings.some(f => f.category === 'Supply Control' || f.title.toLowerCase().includes('mint'));
  const hasWithdraw = findings.some(f => f.category === 'Funds Control' || f.title.toLowerCase().includes('withdraw'));
  const hasHighRiskOwner = findings.some(f => {
    const isOwner = f.category === 'Ownership' || f.title.toLowerCase().includes('owner');
    return isOwner && (f.severity === 'MEDIUM' || f.severity === 'HIGH' || f.severity === 'CRITICAL');
  });

  if (hasHighRiskOwner && hasMint && hasWithdraw) {
    return 'HIGH_RISK'; // Minimum HIGH_RISK even if score is lower
  }

  // Standard verdict mapping based on score
  if (riskScore >= VERDICT_THRESHOLDS.CRITICAL_RISK) return 'CRITICAL_RISK';
  if (riskScore >= VERDICT_THRESHOLDS.HIGH_RISK) return 'HIGH_RISK';
  if (riskScore >= VERDICT_THRESHOLDS.ELEVATED_RISK) return 'ELEVATED_RISK';
  return 'LOW_RISK';
}

/**
 * Normalizes risk score to 0-100 range
 * Uses sigmoid-like normalization to prevent extreme scores
 */
function normalizeScore(rawScore: number): number {
  // Cap at 100, ensure minimum 0
  return Math.max(0, Math.min(100, rawScore));
}

/**
 * Calculates per-category score breakdown
 */
function calculateCategoryBreakdown(findings: RiskFinding[]): CategoryScore[] {
  const categoryGroups = groupByCategory(findings);
  const breakdown: CategoryScore[] = [];
  
  categoryGroups.forEach((categoryFindings, category) => {
    let categoryScore = 0;
    let maxPossibleScore = 0;
    
    categoryFindings.forEach(finding => {
      const weight = SEVERITY_WEIGHTS[finding.severity];
      const confidence = finding.confidence || 1.0;
      categoryScore += weight * confidence;
      maxPossibleScore += weight;
    });
    
    breakdown.push({
      category,
      score: categoryScore,
      findingCount: categoryFindings.length,
      maxPossibleScore
    });
  });
  
  // Sort by score descending
  breakdown.sort((a, b) => b.score - a.score);
  
  return breakdown;
}

/**
 * Generates explanation for why score is high/medium/low
 * Includes details about dangerous combinations
 */
function generateScoreExplanation(
  totalScore: number,
  baseScore: number,
  synergyScore: number,
  synergies: ReturnType<typeof calculateSynergies>,
  categoryBreakdown: CategoryScore[],
  verdict: Verdict
): string {
  const parts: string[] = [];
  
  // Overall assessment based on verdict
  switch (verdict) {
    case 'CRITICAL_RISK':
      parts.push('🚨 **CRITICAL RISK**: This contract exhibits severe risk indicators that pose immediate danger to funds or contract integrity.');
      break;
    case 'HIGH_RISK':
      parts.push('⚠️ **HIGH RISK**: This contract has significant risk factors requiring extreme caution.');
      break;
    case 'ELEVATED_RISK':
      parts.push('⚡ **ELEVATED RISK**: This contract has moderate risk factors that require careful consideration.');
      break;
    case 'LOW_RISK':
      parts.push('✅ **LOW RISK**: This contract shows relatively few risk indicators.');
      break;
  }
  
  // Base score explanation
  parts.push(`\n**Base Score**: ${baseScore.toFixed(1)} points (from ${findings.length} finding${findings.length !== 1 ? 's' : ''} across ${categoryBreakdown.length} categories)`);
  
  // Synergy explanations
  if (synergyScore > 0) {
    parts.push(`\n**Combination Bonuses**: +${synergyScore.toFixed(1)} points from dangerous pattern combinations:`);
    
    if (synergies.mintWithdrawCombo > 0) {
      parts.push(`  • Mint + Withdraw (+${synergies.mintWithdrawCombo}): Significantly increases risk of fund extraction`);
    }
    if (synergies.mintFeeCombo > 0) {
      parts.push(`  • Mint + Fee Manipulation (+${synergies.mintFeeCombo}): Owner can mint tokens and extract value via fees`);
    }
    if (synergies.blacklistPauseCombo > 0) {
      parts.push(`  • Blacklist + Pause (+${synergies.blacklistPauseCombo}): Complete transfer control mechanism`);
    }
    if (synergies.ownerMintWithdrawCombo > 0) {
      parts.push(`  • Owner + Mint + Withdraw (+${synergies.ownerMintWithdrawCombo}): Most dangerous combination - auto-elevated to HIGH_RISK`);
    }
    if (synergies.sameCategoryMultiple > 0) {
      parts.push(`  • Multiple findings in same categories (+${synergies.sameCategoryMultiple.toFixed(1)})`);
    }
    if (synergies.ownerPrivilege > 0) {
      parts.push(`  • Owner privilege concentration (+${synergies.ownerPrivilege.toFixed(1)})`);
    }
    if (synergies.proxyOwnerCombo > 0) {
      parts.push(`  • Proxy + Owner combination (+${synergies.proxyOwnerCombo.toFixed(1)})`);
    }
  }
  
  // Top risk categories
  if (categoryBreakdown.length > 0) {
    parts.push(`\n**Top Risk Categories**:`);
    categoryBreakdown.slice(0, 3).forEach((cat, idx) => {
      parts.push(`  ${idx + 1}. ${cat.category}: ${cat.score.toFixed(1)} points (${cat.findingCount} finding${cat.findingCount > 1 ? 's' : ''})`);
    });
  }
  
  // Final score
  parts.push(`\n**Final Risk Score**: ${totalScore.toFixed(1)}/100`);
  
  return parts.join('\n');
}

/**
 * Calculates advanced risk score with breakdown
 * 
 * @param findings - Array of risk findings
 * @returns Complete risk score breakdown with explanation
 */
export function calculateAdvancedRiskScore(findings: RiskFinding[]): RiskScoreBreakdown {
  // Calculate base score from individual findings
  const baseScore = calculateBaseScore(findings);
  
  // Calculate synergy bonuses from dangerous combinations
  const synergies = calculateSynergies(findings);
  
  // Calculate total raw score
  const rawTotalScore = baseScore + synergies.totalSynergy;
  
  // Normalize to 0-100 range
  const totalScore = normalizeScore(rawTotalScore);
  
  // Determine verdict (may be auto-elevated based on critical findings)
  const verdict = determineVerdict(totalScore, findings);
  
  // If verdict was auto-elevated, adjust score to match
  let finalScore = totalScore;
  if (verdict === 'CRITICAL_RISK' && totalScore < VERDICT_THRESHOLDS.CRITICAL_RISK) {
    finalScore = VERDICT_THRESHOLDS.CRITICAL_RISK; // Minimum for CRITICAL
  } else if (verdict === 'HIGH_RISK' && totalScore < VERDICT_THRESHOLDS.HIGH_RISK) {
    finalScore = VERDICT_THRESHOLDS.HIGH_RISK; // Minimum for HIGH_RISK
  }
  
  // Calculate category breakdown
  const categoryBreakdown = calculateCategoryBreakdown(findings);
  
  // Generate explanation
  const explanation = generateScoreExplanation(
    finalScore,
    baseScore,
    synergies.totalSynergy,
    synergies,
    categoryBreakdown,
    verdict
  );
  
  return {
    totalScore: finalScore,
    baseScore,
    synergyScore: synergies.totalSynergy,
    categoryBreakdown,
    synergies: {
      mintWithdrawCombo: synergies.mintWithdrawCombo,
      mintFeeCombo: synergies.mintFeeCombo,
      blacklistPauseCombo: synergies.blacklistPauseCombo,
      ownerMintWithdrawCombo: synergies.ownerMintWithdrawCombo,
      sameCategoryMultiple: synergies.sameCategoryMultiple,
      ownerPrivilege: synergies.ownerPrivilege,
      proxyOwnerCombo: synergies.proxyOwnerCombo
    },
    explanation
  };
}
