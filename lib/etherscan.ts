// ============================================================================
// ETHERSCAN API CLIENT
// ============================================================================

/**
 * Fetches verified contract source code from Etherscan
 * 
 * For POC: Returns mock data
 * For Production: Replace with real Etherscan API call
 */
export async function fetchContractSource(address: string): Promise<string> {
  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 1500));
  
  // TODO: Replace with real Etherscan API integration
  // const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY;
  // const url = `https://api.etherscan.io/api?module=contract&action=getsourcecode&address=${address}&apikey=${ETHERSCAN_API_KEY}`;
  // const response = await fetch(url);
  // const data = await response.json();
  // return data.result[0].SourceCode;
  
  // Return mock Solidity code with various risk patterns
  return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

contract ExampleToken is Ownable, Pausable {
    string public name = "Example Token";
    string public symbol = "EXT";
    uint256 public totalSupply;
    
    mapping(address => uint256) public balanceOf;
    mapping(address => bool) private _isBlacklisted;
    
    uint256 public taxRate = 5; // 5% tax
    
    event Transfer(address indexed from, address indexed to, uint256 value);
    
    constructor(uint256 _initialSupply) {
        totalSupply = _initialSupply;
        balanceOf[msg.sender] = _initialSupply;
    }
    
    // Owner can mint new tokens
    function mint(address to, uint256 amount) public onlyOwner {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }
    
    // Owner can change tax rate
    function setTaxRate(uint256 newRate) public onlyOwner {
        require(newRate <= 100, "Tax cannot exceed 100%");
        taxRate = newRate;
    }
    
    // Owner can blacklist addresses
    function blacklist(address account) public onlyOwner {
        _isBlacklisted[account] = true;
    }
    
    // Emergency withdraw
    function emergencyWithdraw() public onlyOwner {
        payable(owner()).transfer(address(this).balance);
    }
    
    function transfer(address to, uint256 amount) public whenNotPaused returns (bool) {
        require(!_isBlacklisted[msg.sender], "Sender is blacklisted");
        require(!_isBlacklisted[to], "Recipient is blacklisted");
        require(balanceOf[msg.sender] >= amount, "Insufficient balance");
        
        uint256 tax = (amount * taxRate) / 100;
        uint256 amountAfterTax = amount - tax;
        
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amountAfterTax;
        balanceOf[owner()] += tax;
        
        emit Transfer(msg.sender, to, amountAfterTax);
        return true;
    }
    
    function pause() public onlyOwner {
        _pause();
    }
    
    function unpause() public onlyOwner {
        _unpause();
    }
}`;
}

/**
 * Extracts contract name from source code
 */
export function extractContractName(sourceCode: string): string {
  const nameMatch = sourceCode.match(/contract\s+(\w+)/);
  return nameMatch ? nameMatch[1] : 'Unknown';
}
