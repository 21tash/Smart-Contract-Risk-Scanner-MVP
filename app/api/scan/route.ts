// ============================================================================
// SCAN API ROUTE
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { ScanResult } from '@/types';
import { fetchContractSource, extractContractName } from '@/lib/etherscan';
import { analyzeContract } from '@/lib/analyzer';
import { generateExplanation } from '@/lib/ai-explainer';
import { calculateAdvancedRiskScore, determineVerdict } from '@/lib/risk-scorer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { input, isAddress, useAdvancedScoring } = body;

    if (!input) {
      return NextResponse.json(
        { error: 'Input is required' },
        { status: 400 }
      );
    }

    let sourceCode: string;
    let contractAddress: string | undefined;

    if (isAddress) {
      // Validate Ethereum address format
      if (!/^0x[a-fA-F0-9]{40}$/.test(input)) {
        return NextResponse.json(
          { error: 'Invalid Ethereum address format' },
          { status: 400 }
        );
      }
      contractAddress = input;
      sourceCode = await fetchContractSource(input);
    } else {
      sourceCode = input;
    }

    // Static analysis (AST first, regex fallback)
    const findings = analyzeContract(sourceCode);

    // Advanced risk scoring (with multipliers and breakdown)
    const scoreBreakdown = calculateAdvancedRiskScore(findings);
    const riskScore = scoreBreakdown.totalScore;

    // Determine verdict (consistent with risk scorer)
    const verdict = determineVerdict(riskScore, findings);

    // Generate explanation (uses same verdict logic)
    const explanation = generateExplanation(findings, riskScore);

    // Extract contract name
    const contractName = extractContractName(sourceCode);

    const result: ScanResult = {
      contract_address: contractAddress,
      contract_name: contractName,
      risk_score: riskScore,
      verdict: verdict, // Use verdict from risk scorer for consistency
      findings,
      summary: explanation.summary,
      timestamp: new Date().toISOString(),
      scoreBreakdown: useAdvancedScoring ? scoreBreakdown : undefined
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error('Scan error:', error);
    return NextResponse.json(
      { error: 'Failed to scan contract', details: (error as Error).message },
      { status: 500 }
    );
  }
}
