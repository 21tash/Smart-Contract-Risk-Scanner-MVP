# Smart Contract Risk Scanner - Professional Upgrade

## 🚀 New Features

### 1. Advanced Weighted Risk Scoring

The scanner now uses a sophisticated scoring system with:

- **Base Severity Weights**: CRITICAL (30), HIGH (20), MEDIUM (10), LOW (5)
- **Confidence Scores**: Each finding has a confidence level (0.0-1.0)
- **Contextual Multipliers**:
  - +10% for multiple findings in same category
  - +15% for owner privilege concentration
  - +20% for mint + withdraw combination
  - +25% for proxy + owner combination

**Usage:**
```typescript
import { calculateAdvancedRiskScore } from '@/lib/risk-scorer';

const breakdown = calculateAdvancedRiskScore(findings);
// Returns: { totalScore, baseScore, multiplierScore, categoryBreakdown, explanation }
```

### 2. AST-Based Solidity Parsing

Replaces regex pattern matching with proper AST parsing using `@solidity-parser/parser`:

- **Detects**: Owner-only modifiers, mint functions, withdraw functions, selfdestruct, pause/blacklist, upgradeable patterns
- **Fallback**: Automatically falls back to regex if AST parsing fails
- **Confidence**: AST findings have higher confidence (0.85-1.0) vs regex (0.7)

**Detection Methods:**
- `AST`: Pure AST-based detection (highest confidence)
- `REGEX`: Regex-based detection (fallback)
- `HYBRID`: Combination of both methods

### 3. Contract Comparison Engine

Compare any contract against a reference (known safe) contract:

**API Endpoint:** `POST /api/compare`

**Request:**
```json
{
  "targetContract": "contract source code or address",
  "referenceContract": "reference contract source code or address",
  "targetIsAddress": false,
  "referenceIsAddress": false
}
```

**Response:**
```json
{
  "similarityScore": 75,
  "extraRiskyFeatures": ["mint() (Mint Function)", "emergencyWithdraw() (Withdraw Function)"],
  "missingSafetyFeatures": ["pause() (Pausable)"],
  "comparisonSummary": "...",
  "riskDelta": 28.5,
  "targetFeatures": [...],
  "referenceFeatures": [...]
}
```

## 📊 Enhanced API Response

The scan API now includes optional `scoreBreakdown`:

```json
{
  "risk_score": 65,
  "verdict": "HIGH_RISK",
  "findings": [...],
  "scoreBreakdown": {
    "totalScore": 65,
    "baseScore": 55,
    "multiplierScore": 10,
    "categoryBreakdown": [
      {
        "category": "Mint Function",
        "score": 20,
        "findingCount": 1,
        "maxPossibleScore": 20
      }
    ],
    "multipliers": {
      "sameCategoryMultiple": 0,
      "ownerPrivilege": 5.5,
      "mintWithdrawCombo": 4.5,
      "proxyOwnerCombo": 0
    },
    "explanation": "..."
  }
}
```

**To enable advanced scoring:**
```json
POST /api/scan
{
  "input": "contract source",
  "isAddress": false,
  "useAdvancedScoring": true
}
```

## 🔧 Technical Details

### New Modules

1. **lib/ast-analyzer.ts**: AST parsing and pattern detection
2. **lib/risk-scorer.ts**: Advanced weighted scoring with multipliers
3. **lib/contract-comparator.ts**: Contract comparison engine

### Updated Modules

1. **lib/analyzer.ts**: Now uses AST first, regex fallback
2. **types/index.ts**: Added confidence, AST metadata, score breakdown types

### Backward Compatibility

✅ All existing API responses remain compatible
✅ Legacy `calculateRiskScore()` still available (deprecated)
✅ Findings structure extended (new fields are optional)

## 📦 Dependencies

New dependency:
- `@solidity-parser/parser`: ^0.15.0

Install with:
```bash
npm install
```

## 🎯 Use Cases

### For Token Investors
- Compare new token against known safe ERC20
- Identify extra risky features
- Get detailed risk breakdown

### For Launchpad Reviewers
- Pre-filter contracts before manual review
- Compare against standard templates
- Generate risk reports

### For Auditors
- Quick pre-screening tool
- Identify high-risk patterns early
- Compare against audited contracts

## 🔒 Production Ready

- ✅ Fully typed TypeScript
- ✅ Error handling and fallbacks
- ✅ No external API dependencies
- ✅ Deterministic results
- ✅ Comprehensive documentation
