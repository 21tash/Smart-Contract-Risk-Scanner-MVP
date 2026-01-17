// ============================================================================
// CONTRACT COMPARISON ENGINE
// ============================================================================
// Compares target contract against a reference contract to identify
// extra risky features, missing safety features, and risk delta.
// ============================================================================

import { RiskFinding, ContractComparison, ContractFeature } from '@/types';
import { analyzeContract } from './analyzer';
import { RISK_PATTERNS } from './risk-patterns';

/**
 * Extracts contract features from findings
 */
function extractFeatures(findings: RiskFinding[]): ContractFeature[] {
  const features: ContractFeature[] = [];
  const seen = new Set<string>();
  
  findings.forEach(finding => {
    // Create unique key for feature
    const key = `${finding.category}-${finding.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    
    // Extract function name if available
    const functionName = finding.astMetadata?.functionName || 
                        finding.code_snippet?.match(/function\s+(\w+)/)?.[1] ||
                        'unknown';
    
    features.push({
      type: finding.astMetadata?.nodeType === 'FunctionDefinition' ? 'function' : 'variable',
      name: functionName,
      category: finding.category,
      riskLevel: finding.severity,
      description: finding.description
    });
  });
  
  return features;
}

/**
 * Finds features that exist in target but not in reference
 */
function findExtraFeatures(
  targetFeatures: ContractFeature[],
  referenceFeatures: ContractFeature[]
): ContractFeature[] {
  const referenceSet = new Set(
    referenceFeatures.map(f => `${f.category}-${f.name}`)
  );
  
  return targetFeatures.filter(f => 
    !referenceSet.has(`${f.category}-${f.name}`)
  );
}

/**
 * Finds features that exist in reference but not in target (safety features)
 */
function findMissingFeatures(
  targetFeatures: ContractFeature[],
  referenceFeatures: ContractFeature[]
): ContractFeature[] {
  const targetSet = new Set(
    targetFeatures.map(f => `${f.category}-${f.name}`)
  );
  
  return referenceFeatures.filter(f => 
    !targetSet.has(`${f.category}-${f.name}`)
  );
}

/**
 * Calculates similarity score based on feature overlap
 */
function calculateSimilarityScore(
  targetFeatures: ContractFeature[],
  referenceFeatures: ContractFeature[]
): number {
  if (referenceFeatures.length === 0) return 0;
  
  const targetSet = new Set(
    targetFeatures.map(f => `${f.category}-${f.name}`)
  );
  
  const referenceSet = new Set(
    referenceFeatures.map(f => `${f.category}-${f.name}`)
  );
  
  // Count common features
  let commonCount = 0;
  referenceSet.forEach(feature => {
    if (targetSet.has(feature)) {
      commonCount++;
    }
  });
  
  // Similarity = (common features / reference features) * 100
  return Math.round((commonCount / referenceFeatures.length) * 100);
}

/**
 * Calculates risk delta between two contracts
 */
function calculateRiskDelta(
  targetFindings: RiskFinding[],
  referenceFindings: RiskFinding[]
): number {
  // Simple risk score calculation for comparison
  const weights = { CRITICAL: 30, HIGH: 20, MEDIUM: 10, LOW: 5 };
  
  const targetScore = targetFindings.reduce((sum, f) => {
    return sum + (weights[f.severity] * (f.confidence || 1.0));
  }, 0);
  
  const referenceScore = referenceFindings.reduce((sum, f) => {
    return sum + (weights[f.severity] * (f.confidence || 1.0));
  }, 0);
  
  return targetScore - referenceScore;
}

/**
 * Generates comparison summary
 */
function generateComparisonSummary(
  similarityScore: number,
  extraFeatures: ContractFeature[],
  missingFeatures: ContractFeature[],
  riskDelta: number
): string {
  const parts: string[] = [];
  
  // Similarity assessment
  if (similarityScore >= 80) {
    parts.push(`📊 **High Similarity** (${similarityScore}%): Contracts share most features.`);
  } else if (similarityScore >= 50) {
    parts.push(`📊 **Moderate Similarity** (${similarityScore}%): Contracts share some features.`);
  } else {
    parts.push(`📊 **Low Similarity** (${similarityScore}%): Contracts differ significantly.`);
  }
  
  // Extra risky features
  if (extraFeatures.length > 0) {
    const riskyCount = extraFeatures.filter(f => 
      f.riskLevel === 'HIGH' || f.riskLevel === 'CRITICAL'
    ).length;
    
    parts.push(`\n⚠️ **Extra Risky Features** (${extraFeatures.length}):`);
    extraFeatures.slice(0, 5).forEach(feature => {
      parts.push(`  • ${feature.name} (${feature.category}) - ${feature.riskLevel} risk`);
    });
    if (extraFeatures.length > 5) {
      parts.push(`  ... and ${extraFeatures.length - 5} more`);
    }
  }
  
  // Missing safety features
  if (missingFeatures.length > 0) {
    parts.push(`\n✅ **Missing Safety Features** (${missingFeatures.length}):`);
    missingFeatures.slice(0, 5).forEach(feature => {
      parts.push(`  • ${feature.name} (${feature.category})`);
    });
    if (missingFeatures.length > 5) {
      parts.push(`  ... and ${missingFeatures.length - 5} more`);
    }
  }
  
  // Risk delta
  if (riskDelta > 0) {
    parts.push(`\n📈 **Risk Increase**: Target contract has ${riskDelta.toFixed(1)} higher risk score than reference.`);
  } else if (riskDelta < 0) {
    parts.push(`\n📉 **Risk Decrease**: Target contract has ${Math.abs(riskDelta).toFixed(1)} lower risk score than reference.`);
  } else {
    parts.push(`\n➡️ **Similar Risk**: Both contracts have similar risk scores.`);
  }
  
  // Summary statement
  if (riskDelta > 25) {
    parts.push(`\n🚨 **Conclusion**: Target contract is significantly riskier than the reference. Exercise extreme caution.`);
  } else if (riskDelta > 10) {
    parts.push(`\n⚠️ **Conclusion**: Target contract has notable additional risks compared to the reference.`);
  } else if (riskDelta < -10) {
    parts.push(`\n✅ **Conclusion**: Target contract appears safer than the reference.`);
  } else {
    parts.push(`\n➡️ **Conclusion**: Target contract has similar risk profile to the reference.`);
  }
  
  return parts.join('\n');
}

/**
 * Compares target contract against reference contract
 * 
 * @param targetSourceCode - Source code of contract to analyze
 * @param referenceSourceCode - Source code of reference (known safe) contract
 * @returns Comparison results with similarity score, extra features, and risk delta
 */
export function compareContracts(
  targetSourceCode: string,
  referenceSourceCode: string
): ContractComparison {
  // Analyze both contracts (uses AST first, regex fallback automatically)
  const targetFindings = analyzeContract(targetSourceCode);
  const referenceFindings = analyzeContract(referenceSourceCode);
  
  // Extract features
  const targetFeatures = extractFeatures(targetFindings);
  const referenceFeatures = extractFeatures(referenceFindings);
  
  // Find differences
  const extraFeatures = findExtraFeatures(targetFeatures, referenceFeatures);
  const missingFeatures = findMissingFeatures(targetFeatures, referenceFeatures);
  
  // Calculate metrics
  const similarityScore = calculateSimilarityScore(targetFeatures, referenceFeatures);
  const riskDelta = calculateRiskDelta(targetFindings, referenceFindings);
  
  // Generate summary
  const comparisonSummary = generateComparisonSummary(
    similarityScore,
    extraFeatures,
    missingFeatures,
    riskDelta
  );
  
  // Extract extra risky feature names
  const extraRiskyFeatureNames = extraFeatures
    .filter(f => f.riskLevel === 'HIGH' || f.riskLevel === 'CRITICAL')
    .map(f => `${f.name} (${f.category})`);
  
  // Extract missing safety feature names
  const missingSafetyFeatureNames = missingFeatures
    .filter(f => f.riskLevel === 'LOW' || f.riskLevel === 'MEDIUM')
    .map(f => `${f.name} (${f.category})`);
  
  return {
    similarityScore,
    extraRiskyFeatures: extraRiskyFeatureNames,
    missingSafetyFeatures: missingSafetyFeatureNames,
    comparisonSummary,
    targetFeatures,
    referenceFeatures,
    riskDelta
  };
}

/**
 * Fallback regex-based analysis (used when AST fails)
 */
function analyzeWithRegex(sourceCode: string): RiskFinding[] {
  const findings: RiskFinding[] = [];
  
  RISK_PATTERNS.forEach(({ pattern, severity, category, title, description }) => {
    pattern.lastIndex = 0;
    const matches = sourceCode.match(pattern);
    
    if (matches) {
      const lines = sourceCode.split('\n');
      let lineNumber = 0;
      
      pattern.lastIndex = 0;
      for (let i = 0; i < lines.length; i++) {
        if (pattern.test(lines[i])) {
          lineNumber = i + 1;
          break;
        }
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
  
  return findings;
}
