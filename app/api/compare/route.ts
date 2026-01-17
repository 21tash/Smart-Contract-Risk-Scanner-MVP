// ============================================================================
// CONTRACT COMPARISON API ROUTE
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { ContractComparison } from '@/types';
import { compareContracts } from '@/lib/contract-comparator';
import { fetchContractSource } from '@/lib/etherscan';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { targetContract, referenceContract, targetIsAddress, referenceIsAddress } = body;

    if (!targetContract || !referenceContract) {
      return NextResponse.json(
        { error: 'Both targetContract and referenceContract are required' },
        { status: 400 }
      );
    }

    let targetSourceCode: string;
    let referenceSourceCode: string;

    // Fetch target contract source
    if (targetIsAddress) {
      if (!/^0x[a-fA-F0-9]{40}$/.test(targetContract)) {
        return NextResponse.json(
          { error: 'Invalid target Ethereum address format' },
          { status: 400 }
        );
      }
      targetSourceCode = await fetchContractSource(targetContract);
    } else {
      targetSourceCode = targetContract;
    }

    // Fetch reference contract source
    if (referenceIsAddress) {
      if (!/^0x[a-fA-F0-9]{40}$/.test(referenceContract)) {
        return NextResponse.json(
          { error: 'Invalid reference Ethereum address format' },
          { status: 400 }
        );
      }
      referenceSourceCode = await fetchContractSource(referenceContract);
    } else {
      referenceSourceCode = referenceContract;
    }

    // Compare contracts
    const comparison: ContractComparison = compareContracts(
      targetSourceCode,
      referenceSourceCode
    );

    return NextResponse.json(comparison);
  } catch (error) {
    console.error('Comparison error:', error);
    return NextResponse.json(
      { error: 'Failed to compare contracts', details: (error as Error).message },
      { status: 500 }
    );
  }
}
