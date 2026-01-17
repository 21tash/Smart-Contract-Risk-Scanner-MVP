// ============================================================================
// STATIC ANALYSIS ENGINE
// ============================================================================
// Hybrid analyzer: Uses AST parsing first, falls back to regex if AST fails
// ============================================================================

import { RiskFinding } from '@/types';
import { RISK_PATTERNS } from './risk-patterns';
import { analyzeContractAST } from './ast-analyzer';

/**
 * Checks if owner privileges are actually high-risk by looking for dangerous functions
 */
function hasHighRiskOwnerFunctions(sourceCode: string): boolean {
  const highRiskPatterns = [
    /function\s+\w*mint\w*\s*\(/gi,
    /function\s+\w*withdraw\w*\s*\(/gi,
    /function\s+\w*blacklist\w*\s*\(/gi,
    /function\s+\w*pause\w*\s*\(/gi,
    /selfdestruct|suicide/gi,
    /setTax|setFee|setRate/gi,
    /emergencyWithdraw|drain|sweep/gi
  ];
  
  return highRiskPatterns.some(pattern => {
    pattern.lastIndex = 0;
    return pattern.test(sourceCode);
  });
}

/**
 * Analyzes contract using regex patterns (fallback method)
 * Applies smart owner privilege detection to avoid penalizing standard Ownable
 */
function analyzeWithRegex(sourceCode: string): RiskFinding[] {
  const findings: RiskFinding[] = [];
  let hasOwnerPattern = false;
  let ownerFinding: RiskFinding | null = null;
  
  RISK_PATTERNS.forEach(({ pattern, severity, category, title, description }) => {
    // Reset regex lastIndex to ensure fresh search
    pattern.lastIndex = 0;
    const matches = sourceCode.match(pattern);
    
    if (matches) {
      // Find line number of first match
      const lines = sourceCode.split('\n');
      let lineNumber = 0;
      
      // Reset pattern for line-by-line search
      pattern.lastIndex = 0;
      for (let i = 0; i < lines.length; i++) {
        if (pattern.test(lines[i])) {
          lineNumber = i + 1;
          break;
        }
      }
      
      // Special handling for owner privilege detection
      if (category === 'Ownership' && (title.includes('Owner') || title.includes('Admin'))) {
        hasOwnerPattern = true;
        ownerFinding = {
          severity,
          category,
          title,
          description,
          line_number: lineNumber,
          code_snippet: matches[0],
          confidence: 0.7,
          detectionMethod: 'REGEX'
        };
        // Don't add it yet - we'll check for high-risk functions first
        return;
      }
      
      findings.push({
        severity,
        category,
        title,
        description,
        line_number: lineNumber,
        code_snippet: matches[0],
        confidence: 0.7, // Lower confidence for regex detection
        detectionMethod: 'REGEX'
      });
    }
  });
  
  // Handle owner privilege detection with smart severity
  if (hasOwnerPattern && ownerFinding) {
    const hasHighRisk = hasHighRiskOwnerFunctions(sourceCode);
    
    if (!hasHighRisk) {
      // Downgrade to LOW if no high-risk functions
      ownerFinding.severity = 'LOW';
      ownerFinding.title = 'Owner Privileges Detected (Low Risk)';
      ownerFinding.description = 'Contract has owner/admin modifiers but no high-risk capabilities detected (no mint, withdraw, blacklist, pause, or selfdestruct). Standard Ownable pattern.';
    } else {
      // Keep MEDIUM or upgrade based on context
      // The severity is already set from RISK_PATTERNS
    }
    
    findings.push(ownerFinding);
  }
  
  return findings;
}

/**
 * Merges AST and regex findings, removing duplicates
 */
function mergeFindings(astFindings: RiskFinding[], regexFindings: RiskFinding[]): RiskFinding[] {
  const merged: RiskFinding[] = [...astFindings];
  const seen = new Set<string>();
  
  // Mark AST findings as seen
  astFindings.forEach(f => {
    const key = `${f.category}-${f.title}-${f.line_number}`;
    seen.add(key);
  });
  
  // Add regex findings that don't duplicate AST findings
  regexFindings.forEach(f => {
    const key = `${f.category}-${f.title}-${f.line_number}`;
    if (!seen.has(key)) {
      merged.push(f);
      seen.add(key);
    }
  });
  
  return merged;
}

/**
 * Main analysis function
 * Tries AST parsing first, falls back to regex if AST fails
 * Combines results from both methods
 */
export function analyzeContract(sourceCode: string): RiskFinding[] {
  // Try AST analysis first
  const astFindings = analyzeContractAST(sourceCode);
  
  // Always run regex as backup/complement
  const regexFindings = analyzeWithRegex(sourceCode);
  
  // Merge findings, preferring AST results
  const mergedFindings = mergeFindings(astFindings, regexFindings);
  
  // If we have AST findings, mark hybrid detection
  if (astFindings.length > 0 && regexFindings.length > 0) {
    mergedFindings.forEach(f => {
      if (f.detectionMethod === 'REGEX') {
        // Check if similar AST finding exists
        const hasSimilarAST = astFindings.some(astF => 
          astF.category === f.category && 
          astF.title === f.title
        );
        if (!hasSimilarAST) {
          f.detectionMethod = 'HYBRID';
        }
      }
    });
  }
  
  return mergedFindings;
}

// ============================================================================
// LEGACY RISK SCORING (kept for backward compatibility)
// ============================================================================

/**
 * @deprecated Use calculateAdvancedRiskScore from lib/risk-scorer.ts instead
 */
export function calculateRiskScore(findings: RiskFinding[]): number {
  const weights = {
    CRITICAL: 40,
    HIGH: 25,
    MEDIUM: 10,
    LOW: 5
  };
  
  let score = 0;
  findings.forEach(f => {
    const weight = weights[f.severity];
    const confidence = f.confidence || 1.0;
    score += weight * confidence;
  });
  
  return Math.min(100, score);
}

/**
 * @deprecated Verdict is now determined by generateExplanation in ai-explainer.ts
 */
export function getVerdict(score: number): 'SAFE' | 'CAUTION' | 'HIGH_RISK' | 'POTENTIAL_RUG' {
  if (score >= 75) return 'POTENTIAL_RUG';
  if (score >= 50) return 'HIGH_RISK';
  if (score >= 25) return 'CAUTION';
  return 'SAFE';
}
