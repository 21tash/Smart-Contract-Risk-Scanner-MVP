// ============================================================================
// SOLIDITY AST PARSER & ANALYZER
// ============================================================================
// Uses @solidity-parser/parser to analyze contract structure and detect
// risk patterns via AST traversal instead of regex matching.
// ============================================================================

import { RiskFinding } from '@/types';

// Dynamic import with fallback for @solidity-parser/parser
let parse: ((source: string, options?: any) => any) | null = null;

try {
  const parser = require('@solidity-parser/parser');
  parse = parser.parse;
} catch (error) {
  console.warn('@solidity-parser/parser not available, AST analysis will be skipped');
}

interface ASTNode {
  type: string;
  name?: string;
  body?: any;
  parameters?: any;
  modifiers?: any[];
  statements?: any[];
  expression?: any;
  [key: string]: any;
}

interface ASTContext {
  sourceCode: string;
  lines: string[];
  findings: RiskFinding[];
}

/**
 * Attempts to parse Solidity source code into an AST
 * Returns null if parsing fails or parser is not available (fallback to regex)
 */
export function parseSolidityAST(sourceCode: string): ASTNode | null {
  if (!parse) {
    // Parser not available
    return null;
  }
  
  try {
    const ast = parse(sourceCode, { loc: true });
    return ast;
  } catch (error) {
    // Parsing failed, will fallback to regex
    console.warn('AST parsing failed, falling back to regex:', error);
    return null;
  }
}

/**
 * Extracts line number from AST node location
 */
function getLineNumber(node: any): number {
  if (node.loc?.start?.line) {
    return node.loc.start.line;
  }
  return 0;
}

/**
 * Gets code snippet for a node by extracting from source
 */
function getCodeSnippet(node: any, context: ASTContext): string {
  if (node.loc) {
    const start = node.loc.start.offset || 0;
    const end = node.loc.end.offset || context.sourceCode.length;
    return context.sourceCode.substring(start, end).trim().substring(0, 100);
  }
  return '';
}

/**
 * Checks if a modifier is owner-only (onlyOwner, onlyAdmin, etc.)
 */
function isOwnerOnlyModifier(modifier: any): boolean {
  const name = modifier.name?.name || modifier.name || '';
  const ownerPatterns = ['onlyOwner', 'onlyAdmin', 'onlyRole', 'ownerOnly'];
  return ownerPatterns.some(pattern => 
    name.toLowerCase().includes(pattern.toLowerCase())
  );
}

/**
 * Checks if a function name or body indicates high-risk owner capability
 * High-risk functions: mint, withdraw, blacklist, pause, selfdestruct, fee manipulation
 */
function isHighRiskOwnerFunction(node: any, context: ASTContext): boolean {
  const functionName = (node.name || '').toLowerCase();
  const functionBody = JSON.stringify(node.body || {});
  
  // High-risk function name patterns
  const highRiskPatterns = [
    'mint', 'withdraw', 'blacklist', 'pause', 'unpause',
    'selfdestruct', 'suicide', 'setfee', 'settax', 'setrate',
    'emergency', 'drain', 'sweep', 'rescue'
  ];
  
  // Check function name
  if (highRiskPatterns.some(pattern => functionName.includes(pattern))) {
    return true;
  }
  
  // Check function body for high-risk operations
  const highRiskBodyPatterns = [
    'totalSupply', 'balanceOf', 'transfer', 'selfdestruct',
    'blacklist', '_pause', '_unpause', 'tax', 'fee'
  ];
  
  if (highRiskBodyPatterns.some(pattern => functionBody.includes(pattern))) {
    return true;
  }
  
  return false;
}

/**
 * Detects owner-only functions via AST
 * Only flags as MEDIUM+ severity if owner has high-risk capabilities
 * Otherwise downgrades to LOW to avoid penalizing standard Ownable patterns
 */
function detectOwnerOnlyFunctions(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  const ownerFunctions: any[] = [];
  const highRiskOwnerFunctions: any[] = [];

  // First pass: collect all owner functions
  contractNode.nodes.forEach((node: any) => {
    if (node.type === 'FunctionDefinition') {
      const modifiers = node.modifiers || [];
      const hasOwnerModifier = modifiers.some((mod: any) => isOwnerOnlyModifier(mod));
      
      if (hasOwnerModifier) {
        ownerFunctions.push(node);
        if (isHighRiskOwnerFunction(node, context)) {
          highRiskOwnerFunctions.push(node);
        }
      }
    }
  });

  // If owner exists but no high-risk functions, create a single LOW severity finding
  if (ownerFunctions.length > 0 && highRiskOwnerFunctions.length === 0) {
    const firstOwnerFunction = ownerFunctions[0];
    const lineNumber = getLineNumber(firstOwnerFunction);
    
    context.findings.push({
      severity: 'LOW',
      category: 'Ownership',
      title: 'Owner Privileges Detected (Low Risk)',
      description: 'Contract has owner-only functions but no high-risk capabilities detected (no mint, withdraw, blacklist, pause, or selfdestruct). Standard Ownable pattern.',
      code_snippet: getCodeSnippet(firstOwnerFunction, context),
      line_number: lineNumber,
      confidence: 0.9,
      detectionMethod: 'AST',
      astMetadata: {
        type: 'AST',
        nodeType: 'FunctionDefinition',
        functionName: firstOwnerFunction.name || 'owner',
        lineNumber: lineNumber
      }
    });
    return;
  }

  // If high-risk owner functions exist, flag them individually with MEDIUM+ severity
  highRiskOwnerFunctions.forEach((node: any) => {
    const functionName = node.name || 'unnamed';
    const lineNumber = getLineNumber(node);
    
    // Determine severity based on function type
    let severity: 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'MEDIUM';
    const funcNameLower = functionName.toLowerCase();
    
    if (funcNameLower.includes('selfdestruct') || funcNameLower.includes('suicide')) {
      severity = 'CRITICAL';
    } else if (funcNameLower.includes('mint') || funcNameLower.includes('withdraw') || funcNameLower.includes('emergency')) {
      severity = 'HIGH';
    } else if (funcNameLower.includes('blacklist') || funcNameLower.includes('pause')) {
      severity = 'MEDIUM';
    }
    
    context.findings.push({
      severity,
      category: 'Ownership',
      title: `Owner-Only High-Risk Function: ${functionName}`,
      description: `Function "${functionName}" is owner-only and can directly affect user funds or token transfers.`,
      code_snippet: getCodeSnippet(node, context),
      line_number: lineNumber,
      confidence: 0.95,
      detectionMethod: 'AST',
      astMetadata: {
        type: 'AST',
        nodeType: 'FunctionDefinition',
        functionName: functionName,
        lineNumber: lineNumber
      }
    });
  });
}

/**
 * Detects mint functions that increase totalSupply
 */
function detectMintFunctions(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  contractNode.nodes.forEach((node: any) => {
    if (node.type === 'FunctionDefinition') {
      const functionName = (node.name || '').toLowerCase();
      
      // Check if function name contains "mint"
      if (functionName.includes('mint')) {
        // Check if function modifies totalSupply or balance
        const modifiesSupply = checkModifiesSupply(node, context);
        
        if (modifiesSupply) {
          const lineNumber = getLineNumber(node);
          
          context.findings.push({
          severity: 'HIGH',
          category: 'Supply Control',
            title: `Mint Function Detected: ${node.name || 'unnamed'}`,
            description: `Function "${node.name || 'unnamed'}" can create new tokens, potentially devaluing existing holdings.`,
            code_snippet: getCodeSnippet(node, context),
            line_number: lineNumber,
            confidence: 0.9,
            detectionMethod: 'AST',
            astMetadata: {
              type: 'AST',
              nodeType: 'FunctionDefinition',
              functionName: node.name,
              lineNumber: lineNumber
            }
          });
        }
      }
    }
  });
}

/**
 * Checks if a function modifies totalSupply or balance mappings
 */
function checkModifiesSupply(node: ASTNode, context: ASTContext): boolean {
  if (!node.body?.statements) return false;
  
  const statements = node.body.statements;
  const supplyKeywords = ['totalSupply', 'balanceOf', '_mint', '_safeMint'];
  
  // Simple check: look for assignments or function calls with supply keywords
  for (const stmt of statements) {
    const stmtStr = JSON.stringify(stmt);
    if (supplyKeywords.some(keyword => stmtStr.includes(keyword))) {
      return true;
    }
  }
  
  return false;
}

/**
 * Detects withdraw/emergency withdraw functions
 */
function detectWithdrawFunctions(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  contractNode.nodes.forEach((node: any) => {
    if (node.type === 'FunctionDefinition') {
      const functionName = (node.name || '').toLowerCase();
      
      if (functionName.includes('withdraw') || functionName.includes('emergency')) {
        // Check if function transfers ETH or tokens
        const transfersValue = checkTransfersValue(node, context);
        
        if (transfersValue) {
          const lineNumber = getLineNumber(node);
          
          context.findings.push({
          severity: 'HIGH',
          category: 'Funds Control',
            title: `Withdraw Function Detected: ${node.name || 'unnamed'}`,
            description: `Function "${node.name || 'unnamed'}" can withdraw funds from the contract.`,
            code_snippet: getCodeSnippet(node, context),
            line_number: lineNumber,
            confidence: 0.85,
            detectionMethod: 'AST',
            astMetadata: {
              type: 'AST',
              nodeType: 'FunctionDefinition',
              functionName: node.name,
              lineNumber: lineNumber
            }
          });
        }
      }
    }
  });
}

/**
 * Checks if function transfers ETH or tokens
 */
function checkTransfersValue(node: ASTNode, context: ASTContext): boolean {
  if (!node.body?.statements) return false;
  
  const statements = node.body.statements;
  const transferKeywords = ['transfer', 'send', 'call', 'transferFrom', 'safeTransfer'];
  
  for (const stmt of statements) {
    const stmtStr = JSON.stringify(stmt);
    if (transferKeywords.some(keyword => stmtStr.includes(keyword))) {
      return true;
    }
  }
  
  return false;
}

/**
 * Detects selfdestruct calls
 */
function detectSelfDestruct(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  function traverseNode(node: any): void {
    if (!node) return;
    
    // Check for selfdestruct call
    if (node.type === 'FunctionCall' && node.expression) {
      const exprName = node.expression.name || '';
      if (exprName === 'selfdestruct' || exprName === 'suicide') {
        const lineNumber = getLineNumber(node);
        
        context.findings.push({
          severity: 'CRITICAL',
          category: 'Critical',
          title: 'Self-Destruct Capability Detected',
          description: 'Contract contains selfdestruct call, which can destroy the contract and lock funds permanently.',
          code_snippet: getCodeSnippet(node, context),
          line_number: lineNumber,
          confidence: 1.0,
          detectionMethod: 'AST',
          astMetadata: {
            type: 'AST',
            nodeType: 'FunctionCall',
            functionName: 'selfdestruct',
            lineNumber: lineNumber
          }
        });
      }
    }
    
    // Recursively traverse children
    for (const key in node) {
      if (key !== 'parent' && typeof node[key] === 'object') {
        if (Array.isArray(node[key])) {
          node[key].forEach((child: any) => traverseNode(child));
        } else {
          traverseNode(node[key]);
        }
      }
    }
  }
  
  traverseNode(contractNode);
}

/**
 * Detects pause/unpause functionality
 */
function detectPausable(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  contractNode.nodes.forEach((node: any) => {
    if (node.type === 'FunctionDefinition') {
      const functionName = (node.name || '').toLowerCase();
      
      if (functionName === 'pause' || functionName === 'unpause') {
        const lineNumber = getLineNumber(node);
        
        context.findings.push({
          severity: 'LOW',
          category: 'Transfer Restrictions',
          title: `Pausable Function Detected: ${node.name}`,
          description: `Function "${node.name}" can pause/unpause contract operations, potentially freezing transfers.`,
          code_snippet: getCodeSnippet(node, context),
          line_number: lineNumber,
          confidence: 0.9,
          detectionMethod: 'AST',
          astMetadata: {
            type: 'AST',
            nodeType: 'FunctionDefinition',
            functionName: node.name,
            lineNumber: lineNumber
          }
        });
      }
    }
    
    // Check for whenNotPaused modifier usage
    if (node.type === 'FunctionDefinition' && node.modifiers) {
      const hasPauseModifier = node.modifiers.some((mod: any) => {
        const modName = (mod.name?.name || mod.name || '').toLowerCase();
        return modName.includes('pause');
      });
      
      if (hasPauseModifier) {
        const lineNumber = getLineNumber(node);
        context.findings.push({
          severity: 'LOW',
          category: 'Transfer Restrictions',
          title: 'Pausable Modifier Detected',
          description: 'Function uses pausable modifier, contract can be paused by owner.',
          code_snippet: getCodeSnippet(node, context),
          line_number: lineNumber,
          confidence: 0.8,
          detectionMethod: 'AST',
          astMetadata: {
            type: 'AST',
            nodeType: 'ModifierInvocation',
            functionName: node.name,
            lineNumber: lineNumber
          }
        });
      }
    }
  });
}

/**
 * Detects blacklist functionality
 */
function detectBlacklist(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  // Check for blacklist mappings and functions
  contractNode.nodes.forEach((node: any) => {
    // Check for blacklist mapping
    if (node.type === 'VariableDeclaration') {
      const varName = (node.name || '').toLowerCase();
      if (varName.includes('blacklist') || varName.includes('isblacklisted')) {
        const lineNumber = getLineNumber(node);
        
        context.findings.push({
          severity: 'MEDIUM',
          category: 'Transfer Restrictions',
          title: 'Blacklist Mechanism Detected',
          description: 'Contract contains blacklist mapping that can block addresses from transferring tokens.',
          code_snippet: getCodeSnippet(node, context),
          line_number: lineNumber,
          confidence: 0.85,
          detectionMethod: 'AST',
          astMetadata: {
            type: 'AST',
            nodeType: 'VariableDeclaration',
            functionName: node.name,
            lineNumber: lineNumber
          }
        });
      }
    }
    
    // Check for blacklist functions
    if (node.type === 'FunctionDefinition') {
      const functionName = (node.name || '').toLowerCase();
      if (functionName.includes('blacklist')) {
        const lineNumber = getLineNumber(node);
        
        context.findings.push({
          severity: 'MEDIUM',
          category: 'Transfer Restrictions',
          title: `Blacklist Function Detected: ${node.name}`,
          description: `Function "${node.name}" can blacklist addresses, preventing token transfers.`,
          code_snippet: getCodeSnippet(node, context),
          line_number: lineNumber,
          confidence: 0.9,
          detectionMethod: 'AST',
          astMetadata: {
            type: 'AST',
            nodeType: 'FunctionDefinition',
            functionName: node.name,
            lineNumber: lineNumber
          }
        });
      }
    }
  });
}

/**
 * Detects upgradeable/proxy patterns
 */
function detectUpgradeability(contractNode: ASTNode, context: ASTContext): void {
  if (!contractNode.nodes) return;

  // Check for delegatecall
  function findDelegateCall(node: any): boolean {
    if (!node) return false;
    
    if (node.type === 'FunctionCall' && node.expression) {
      const exprName = node.expression.name || '';
      if (exprName === 'delegatecall') {
        return true;
      }
    }
    
    for (const key in node) {
      if (key !== 'parent' && typeof node[key] === 'object') {
        if (Array.isArray(node[key])) {
          if (node[key].some((child: any) => findDelegateCall(child))) {
            return true;
          }
        } else if (findDelegateCall(node[key])) {
          return true;
        }
      }
    }
    
    return false;
  }
  
  // Check contract name/inheritance for proxy patterns
  const contractName = (contractNode.name || '').toLowerCase();
  const hasProxyName = contractName.includes('proxy') || contractName.includes('upgradeable');
  
  // Check for delegatecall usage
  const hasDelegateCall = findDelegateCall(contractNode);
  
  if (hasProxyName || hasDelegateCall) {
    const lineNumber = getLineNumber(contractNode);
    
    context.findings.push({
      severity: 'HIGH',
      category: 'Upgradeability',
      title: 'Proxy/Upgradeable Pattern Detected',
      description: 'Contract appears to be upgradeable via proxy pattern or delegatecall, allowing logic changes after deployment.',
      code_snippet: getCodeSnippet(contractNode, context),
      line_number: lineNumber,
      confidence: hasDelegateCall ? 0.95 : 0.7,
      detectionMethod: 'AST',
      astMetadata: {
        type: 'AST',
        nodeType: 'ContractDefinition',
        functionName: contractNode.name,
        lineNumber: lineNumber
      }
    });
  }
}

/**
 * Main AST analysis function
 * Analyzes contract AST and returns findings
 */
export function analyzeContractAST(sourceCode: string): RiskFinding[] {
  const ast = parseSolidityAST(sourceCode);
  
  if (!ast) {
    // AST parsing failed, return empty array (will fallback to regex)
    return [];
  }
  
  const context: ASTContext = {
    sourceCode,
    lines: sourceCode.split('\n'),
    findings: []
  };
  
  // Find contract definitions
  if (ast.children) {
    ast.children.forEach((child: any) => {
      if (child.type === 'ContractDefinition') {
        // Run all detection functions
        detectOwnerOnlyFunctions(child, context);
        detectMintFunctions(child, context);
        detectWithdrawFunctions(child, context);
        detectSelfDestruct(child, context);
        detectPausable(child, context);
        detectBlacklist(child, context);
        detectUpgradeability(child, context);
      }
    });
  }
  
  return context.findings;
}
