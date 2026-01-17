// ============================================================================
// RULE-BASED EXPLANATION ENGINE
// ============================================================================
// Deterministic, local explanation generator for smart contract risk analysis.
// No external APIs, no network calls, no async operations.
// Generates audit-style summaries with professional, neutral tone.
// ============================================================================

import { RiskFinding, Verdict } from '@/types';

/**
 * Explanation result containing human-readable summary and verdict
 */
export interface ExplanationResult {
  summary: string;
  verdict: Verdict;
}

/**
 * Category keywords for grouping and referencing specific risk types
 */
const CATEGORY_KEYWORDS = {
  owner: ['Owner', 'Ownership', 'onlyOwner', 'onlyAdmin'],
  mint: ['Mint', 'mint', 'Supply Control'],
  withdraw: ['Withdraw', 'emergencyWithdraw', 'Funds Control'],
  upgrade: ['Upgradeability', 'Proxy', 'upgradeable', 'delegatecall'],
  blacklist: ['Blacklist', 'blacklist', 'Transfer Restrictions'],
  pause: ['Pausable', 'pause', 'Transfer Restrictions'],
  fee: ['Fee', 'Tax', 'fee', 'tax', 'Funds Control'],
  selfdestruct: ['Critical', 'selfdestruct', 'suicide']
} as const;

/**
 * Determines verdict based on risk score thresholds
 * NOTE: This function should match the logic in lib/risk-scorer.ts for consistency
 * 
 * @param riskScore - Risk score from 0-100
 * @param findings - Array of findings to check for critical patterns
 * @returns Verdict category
 */
function determineVerdictLocal(riskScore: number, findings: RiskFinding[]): Verdict {
  // Check for selfdestruct - auto CRITICAL_RISK
  const hasSelfDestruct = findings.some(f => 
    f.category === 'Critical' || 
    f.title.toLowerCase().includes('selfdestruct')
  );
  if (hasSelfDestruct) return 'CRITICAL_RISK';

  // Check for owner + mint + withdraw - auto HIGH_RISK minimum
  const hasMint = findings.some(f => f.category === 'Supply Control' || f.title.toLowerCase().includes('mint'));
  const hasWithdraw = findings.some(f => f.category === 'Funds Control' || f.title.toLowerCase().includes('withdraw'));
  const hasHighRiskOwner = findings.some(f => {
    const isOwner = f.category === 'Ownership' || f.title.toLowerCase().includes('owner');
    return isOwner && (f.severity === 'MEDIUM' || f.severity === 'HIGH' || f.severity === 'CRITICAL');
  });
  if (hasHighRiskOwner && hasMint && hasWithdraw) return 'HIGH_RISK';

  // Standard thresholds
  if (riskScore >= 81) return 'CRITICAL_RISK';
  if (riskScore >= 51) return 'HIGH_RISK';
  if (riskScore >= 21) return 'ELEVATED_RISK';
  return 'LOW_RISK';
}

/**
 * Groups findings by severity level
 */
function groupFindingsBySeverity(findings: RiskFinding[]): {
  critical: RiskFinding[];
  high: RiskFinding[];
  medium: RiskFinding[];
  low: RiskFinding[];
} {
  return {
    critical: findings.filter(f => f.severity === 'CRITICAL'),
    high: findings.filter(f => f.severity === 'HIGH'),
    medium: findings.filter(f => f.severity === 'MEDIUM'),
    low: findings.filter(f => f.severity === 'LOW')
  };
}

/**
 * Checks if findings contain specific risk categories
 */
function hasCategory(findings: RiskFinding[], keywords: readonly string[]): boolean {
  return findings.some(f => 
    keywords.some(keyword => 
      f.category.toLowerCase().includes(keyword.toLowerCase()) ||
      f.title.toLowerCase().includes(keyword.toLowerCase())
    )
  );
}

/**
 * Detects dangerous pattern combinations
 */
function detectDangerousCombinations(findings: RiskFinding[]): string[] {
  const combinations: string[] = [];
  
  const hasMint = hasCategory(findings, CATEGORY_KEYWORDS.mint);
  const hasWithdraw = hasCategory(findings, CATEGORY_KEYWORDS.withdraw);
  const hasFee = hasCategory(findings, CATEGORY_KEYWORDS.fee);
  const hasBlacklist = hasCategory(findings, CATEGORY_KEYWORDS.blacklist);
  const hasPause = hasCategory(findings, CATEGORY_KEYWORDS.pause);
  const hasHighRiskOwner = findings.some(f => {
    const isOwner = f.category === 'Ownership' || f.title.toLowerCase().includes('owner');
    return isOwner && (f.severity === 'MEDIUM' || f.severity === 'HIGH' || f.severity === 'CRITICAL');
  });

  // Combination 1: Mint + Withdraw
  if (hasMint && hasWithdraw) {
    combinations.push('Mint + Withdraw: This combination significantly increases the risk of fund extraction. The owner can create unlimited tokens and withdraw contract funds.');
  }

  // Combination 2: Mint + Fee Manipulation
  if (hasMint && hasFee) {
    combinations.push('Mint + Fee Manipulation: Owner can mint tokens and extract value through adjustable fees, potentially devaluing holdings.');
  }

  // Combination 3: Blacklist + Pause
  if (hasBlacklist && hasPause) {
    combinations.push('Blacklist + Pause: Complete transfer control mechanism. Owner can freeze all transfers and block specific addresses.');
  }

  // Combination 4: Owner + Mint + Withdraw (most dangerous)
  if (hasHighRiskOwner && hasMint && hasWithdraw) {
    combinations.push('Owner + Mint + Withdraw: Most dangerous combination detected. Owner has full control over token supply and fund extraction. This pattern is strongly associated with rug-pull risks.');
  }

  return combinations;
}

/**
 * Builds a detailed summary by severity groups
 */
function buildDetailedSummary(grouped: ReturnType<typeof groupFindingsBySeverity>): string {
  const parts: string[] = [];

  // CRITICAL findings
  if (grouped.critical.length > 0) {
    const categories = [...new Set(grouped.critical.map(f => f.category))];
    parts.push(`**CRITICAL RISKS (${grouped.critical.length})**: ${categories.join(', ')}. These pose immediate danger to funds or contract integrity.`);
  }

  // HIGH findings
  if (grouped.high.length > 0) {
    const categories = [...new Set(grouped.high.map(f => f.category))];
    parts.push(`**HIGH RISKS (${grouped.high.length})**: ${categories.join(', ')}. Significant control mechanisms that could be exploited.`);
  }

  // MEDIUM findings
  if (grouped.medium.length > 0) {
    const categories = [...new Set(grouped.medium.map(f => f.category))];
    parts.push(`**MEDIUM RISKS (${grouped.medium.length})**: ${categories.join(', ')}. Standard features that require careful consideration.`);
  }

  // LOW findings
  if (grouped.low.length > 0) {
    const categories = [...new Set(grouped.low.map(f => f.category))];
    parts.push(`**LOW RISKS (${grouped.low.length})**: ${categories.join(', ')}. Minor concerns that may still impact functionality.`);
  }

  return parts.join('\n\n');
}

/**
 * Builds category-specific warnings
 */
function buildCategoryWarnings(findings: RiskFinding[]): string {
  const warnings: string[] = [];

  // Only warn about owner privileges if they're high-risk (MEDIUM+ severity)
  const highRiskOwnerFindings = findings.filter(f => 
    (f.category === 'Ownership' || f.title.toLowerCase().includes('owner')) &&
    (f.severity === 'MEDIUM' || f.severity === 'HIGH' || f.severity === 'CRITICAL')
  );
  
  if (highRiskOwnerFindings.length > 0) {
    warnings.push('**Owner Privileges**: Contract has owner/admin controls with high-risk capabilities (mint, withdraw, blacklist, pause, or selfdestruct).');
  } else if (hasCategory(findings, CATEGORY_KEYWORDS.owner)) {
    warnings.push('**Owner Privileges**: Contract has owner/admin controls but no high-risk capabilities detected. Standard Ownable pattern.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.mint)) {
    warnings.push('**Minting Ability**: Contract can create new tokens, potentially devaluing existing holdings.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.withdraw)) {
    warnings.push('**Withdrawal Controls**: Emergency withdraw functions could drain contract funds.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.upgrade)) {
    warnings.push('**Upgradeability**: Contract logic can be changed after deployment, risking malicious updates.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.blacklist)) {
    warnings.push('**Blacklist Mechanism**: Addresses can be blocked from transferring tokens.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.pause)) {
    warnings.push('**Pausable Functionality**: Contract can freeze all transfers, potentially locking funds.');
  }

  if (hasCategory(findings, CATEGORY_KEYWORDS.selfdestruct)) {
    warnings.push('**Self-Destruct Capability**: Contract can be destroyed, potentially locking funds permanently.');
  }

  return warnings.length > 0 ? warnings.join('\n\n') : '';
}

/**
 * Generates human-readable explanation based on findings and risk score
 * 
 * This is a completely deterministic, rule-based function with no external dependencies.
 * It analyzes findings by severity, groups them by category, and generates clear warnings.
 * Uses professional, audit-style language - never exaggerates or guarantees safety.
 * 
 * @param findings - Array of risk findings from static analysis
 * @param riskScore - Calculated risk score from 0-100
 * @returns Explanation result with summary and verdict
 */
export function generateExplanation(
  findings: RiskFinding[],
  riskScore: number
): ExplanationResult {
  const verdict = determineVerdictLocal(riskScore, findings);
  const grouped = groupFindingsBySeverity(findings);
  const totalFindings = findings.length;
  const dangerousCombinations = detectDangerousCombinations(findings);

  // Build summary sections
  const sections: string[] = [];

  // Header based on verdict
  switch (verdict) {
    case 'CRITICAL_RISK':
      sections.push('## CRITICAL RISK ASSESSMENT');
      sections.push(`Risk Score: ${riskScore.toFixed(1)}/100 | Findings: ${totalFindings}`);
      sections.push('\nThis contract exhibits severe risk indicators that strongly suggest potential fund loss or rug-pull. **DO NOT INTERACT** without professional auditing and thorough due diligence.');
      break;

    case 'HIGH_RISK':
      sections.push('## HIGH RISK ASSESSMENT');
      sections.push(`Risk Score: ${riskScore.toFixed(1)}/100 | Findings: ${totalFindings}`);
      sections.push('\nThis contract has significant centralization and control mechanisms. The owner has extensive powers that could be misused. Exercise extreme caution and verify the team\'s reputation before interacting.');
      break;

    case 'ELEVATED_RISK':
      sections.push('## ELEVATED RISK ASSESSMENT');
      sections.push(`Risk Score: ${riskScore.toFixed(1)}/100 | Findings: ${totalFindings}`);
      sections.push('\nStandard owner privileges and control mechanisms detected. While common in many contracts, these features could be abused. Verify the project\'s legitimacy and consider the risks before investing.');
      break;

    case 'LOW_RISK':
      sections.push('## LOW RISK ASSESSMENT');
      sections.push(`Risk Score: ${riskScore.toFixed(1)}/100 | Findings: ${totalFindings}`);
      sections.push('\nBasic analysis shows relatively few concerning patterns. However, this is not a guarantee of safety. Always conduct thorough research and consider a professional audit for large investments.');
      break;
  }

  // Dangerous combinations section (critical to highlight)
  if (dangerousCombinations.length > 0) {
    sections.push('\n---\n');
    sections.push('## DANGEROUS PATTERN COMBINATIONS');
    sections.push('\nThe following combinations significantly increase risk:');
    dangerousCombinations.forEach((combo, idx) => {
      sections.push(`\n${idx + 1}. ${combo}`);
    });
  }

  // Add detailed findings breakdown if any exist
  if (totalFindings > 0) {
    sections.push('\n---\n');
    sections.push('## DETECTED ISSUES BY SEVERITY');
    sections.push('\n' + buildDetailedSummary(grouped));
  }

  // Add category-specific warnings
  const categoryWarnings = buildCategoryWarnings(findings);
  if (categoryWarnings) {
    sections.push('\n---\n');
    sections.push('## KEY RISK CATEGORIES');
    sections.push('\n' + categoryWarnings);
  }

  // Add recommendations based on verdict
  sections.push('\n---\n');
  sections.push('## RECOMMENDATIONS');
  
  switch (verdict) {
    case 'CRITICAL_RISK':
      sections.push('\n**DO NOT INTERACT** with this contract without:');
      sections.push('• Professional security audit');
      sections.push('• Verification of team identity and reputation');
      sections.push('• Understanding all owner privileges and their implications');
      sections.push('• Reviewing contract source code thoroughly');
      sections.push('• Checking for known scam reports or warnings');
      break;

    case 'HIGH_RISK':
      sections.push('\n**PROCEED WITH EXTREME CAUTION**:');
      sections.push('• Verify project team and their track record');
      sections.push('• Understand all owner controls and their potential impact');
      sections.push('• Consider professional audit before large investments');
      sections.push('• Monitor contract for suspicious activity');
      sections.push('• Only invest what you can afford to lose');
      break;

    case 'ELEVATED_RISK':
      sections.push('\n**STANDARD PRECAUTIONS RECOMMENDED**:');
      sections.push('• Research the project and team thoroughly');
      sections.push('• Understand owner privileges and how they\'re used');
      sections.push('• Review contract documentation and community feedback');
      sections.push('• Start with small amounts to test functionality');
      break;

    case 'LOW_RISK':
      sections.push('\n**BASIC DUE DILIGENCE STILL REQUIRED**:');
      sections.push('• Review contract source code yourself');
      sections.push('• Verify project legitimacy and community');
      sections.push('• Consider professional audit for significant investments');
      sections.push('• Stay informed about contract updates and changes');
      break;
  }

  // Final disclaimer
  sections.push('\n---\n');
  sections.push('**DISCLAIMER**: This analysis is automated and based on pattern detection. It is not financial advice. Always conduct your own research and consider professional audits before making investment decisions. This tool does not guarantee safety or predict future behavior.');

  return {
    summary: sections.join('\n'),
    verdict
  };
}
