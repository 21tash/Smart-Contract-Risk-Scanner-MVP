// ============================================================================
// RISK DETECTION PATTERNS (HEURISTICS)
// ============================================================================
// Regex patterns used as fallback when AST parsing fails
// Categories are standardized: Ownership, Funds Control, Supply Control, Transfer Restrictions
// ============================================================================

import { RiskPattern } from '@/types';

export const RISK_PATTERNS: RiskPattern[] = [
  // ============================================================================
  // SUPPLY CONTROL RISKS
  // ============================================================================
  {
    pattern: /function\s+(\w*mint\w*)\s*\(/gi,
    severity: 'HIGH',
    category: 'Supply Control',
    title: 'Unrestricted Minting Detected',
    description: 'Contract contains mint functions that could allow unlimited token creation, potentially devaluing holdings.'
  },
  
  // ============================================================================
  // OWNERSHIP RISKS
  // ============================================================================
  {
    pattern: /onlyOwner|onlyAdmin|Ownable/gi,
    severity: 'MEDIUM', // Will be downgraded to LOW if no high-risk functions found
    category: 'Ownership',
    title: 'Owner Privileges Detected',
    description: 'Contract has owner/admin modifiers. Severity will be adjusted based on whether owner has high-risk capabilities (mint, withdraw, blacklist, pause, selfdestruct).'
  },
  
  // ============================================================================
  // UPGRADEABILITY RISKS
  // ============================================================================
  {
    pattern: /delegatecall|Proxy|upgradeable/gi,
    severity: 'HIGH',
    category: 'Upgradeability',
    title: 'Proxy/Upgradeable Pattern Found',
    description: 'Contract logic can be changed after deployment. Owner could replace code with malicious implementation.'
  },
  
  // ============================================================================
  // CRITICAL VULNERABILITIES
  // ============================================================================
  {
    pattern: /selfdestruct|suicide/gi,
    severity: 'CRITICAL',
    category: 'Critical',
    title: 'Self-Destruct Capability',
    description: 'Contract can be destroyed, potentially locking funds permanently or causing total loss.'
  },
  
  // ============================================================================
  // TRANSFER RESTRICTIONS
  // ============================================================================
  {
    pattern: /blacklist|isBlacklisted|_isBlacklisted/gi,
    severity: 'MEDIUM',
    category: 'Transfer Restrictions',
    title: 'Blacklist Mechanism Present',
    description: 'Contract can blacklist addresses, preventing them from transferring tokens.'
  },
  {
    pattern: /pause|unpause|whenNotPaused/gi,
    severity: 'LOW',
    category: 'Transfer Restrictions',
    title: 'Pausable Functionality',
    description: 'Contract can be paused by owner, freezing all transfers. Could be used maliciously.'
  },
  
  // ============================================================================
  // FUNDS CONTROL RISKS
  // ============================================================================
  {
    pattern: /(tax|fee)\s*=|setTax|setFee/gi,
    severity: 'MEDIUM',
    category: 'Funds Control',
    title: 'Modifiable Fees/Taxes',
    description: 'Owner can change transaction fees or taxes after deployment, potentially to 100%.'
  },
  {
    pattern: /withdraw\s*\(|emergencyWithdraw/gi,
    severity: 'HIGH',
    category: 'Funds Control',
    title: 'Emergency Withdraw Found',
    description: 'Contract has withdrawal functions that could be used to drain funds.'
  }
];
