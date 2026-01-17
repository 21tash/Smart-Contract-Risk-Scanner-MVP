'use client';

import React, { useState } from 'react';
import { Upload, AlertTriangle, Shield, Activity, CheckCircle, XCircle } from 'lucide-react';
import { ScanResult, RiskFinding } from '@/types';

// ============================================================================
// UI COMPONENTS
// ============================================================================

const SeverityBadge: React.FC<{ severity: RiskFinding['severity'] }> = ({ severity }) => {
  const colors = {
    CRITICAL: 'bg-red-100 text-red-800 border-red-300',
    HIGH: 'bg-orange-100 text-orange-800 border-orange-300',
    MEDIUM: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    LOW: 'bg-blue-100 text-blue-800 border-blue-300'
  };
  
  return (
    <span className={`px-2 py-1 text-xs font-semibold rounded border ${colors[severity]}`}>
      {severity}
    </span>
  );
};

const VerdictDisplay: React.FC<{ verdict: ScanResult['verdict'], score: number }> = ({ verdict, score }) => {
  const config = {
    LOW_RISK: { 
      icon: CheckCircle, 
      color: 'text-green-600', 
      bg: 'bg-green-50', 
      border: 'border-green-300',
      barColor: 'bg-green-500',
      label: 'Low Risk'
    },
    ELEVATED_RISK: { 
      icon: AlertTriangle, 
      color: 'text-yellow-600', 
      bg: 'bg-yellow-50', 
      border: 'border-yellow-300',
      barColor: 'bg-yellow-500',
      label: 'Elevated Risk'
    },
    HIGH_RISK: { 
      icon: AlertTriangle, 
      color: 'text-orange-600', 
      bg: 'bg-orange-50', 
      border: 'border-orange-300',
      barColor: 'bg-orange-500',
      label: 'High Risk'
    },
    CRITICAL_RISK: { 
      icon: XCircle, 
      color: 'text-red-600', 
      bg: 'bg-red-50', 
      border: 'border-red-300',
      barColor: 'bg-red-600',
      label: 'Critical Risk'
    }
  };
  
  const verdictConfig = config[verdict];
  const { icon: Icon, color, bg, border, barColor, label } = verdictConfig;
  
  return (
    <div className={`p-6 rounded-lg border-2 ${bg} ${border}`}>
      <div className="flex items-center gap-3 mb-4">
        <Icon className={`w-8 h-8 ${color}`} />
        <div>
          <div className="text-2xl font-bold">{label}</div>
          <div className="text-sm text-gray-600">Risk Score: {score.toFixed(1)}/100</div>
        </div>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-3">
        <div 
          className={`h-3 rounded-full ${barColor}`}
          style={{ width: `${Math.min(100, score)}%` }}
        />
      </div>
    </div>
  );
};

// ============================================================================
// MAIN APP COMPONENT
// ============================================================================

export default function SmartContractScanner() {
  const [inputType, setInputType] = useState<'address' | 'upload'>('address');
  const [address, setAddress] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.name.endsWith('.sol')) {
      setFile(selectedFile);
    } else {
      alert('Please upload a .sol file');
    }
  };
  
  const handleScan = async () => {
    if (inputType === 'address' && !address) {
      alert('Please enter a contract address');
      return;
    }
    if (inputType === 'upload' && !file) {
      alert('Please upload a Solidity file');
      return;
    }
    
    setLoading(true);
    setResult(null);
    
    try {
      let input: string;
      if (inputType === 'address') {
        input = address;
      } else {
        input = await file!.text();
      }
      
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          input,
          isAddress: inputType === 'address'
        })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to scan contract');
      }
      
      const scanResult = await response.json();
      setResult(scanResult);
    } catch (error) {
      alert('Error scanning contract: ' + (error as Error).message);
    } finally {
      setLoading(false);
    }
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 text-white p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Shield className="w-12 h-12 text-blue-400" />
            <h1 className="text-5xl font-bold bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
              Smart Contract Risk Scanner
            </h1>
          </div>
          <p className="text-gray-400 text-lg">
            Analyze Ethereum smart contracts for security risks and rug-pull indicators
          </p>
        </div>
        
        {/* Input Section */}
        {!result && (
          <div className="bg-gray-800 rounded-xl p-8 shadow-2xl border border-gray-700">
            <div className="flex gap-4 mb-6">
              <button
                onClick={() => setInputType('address')}
                className={`flex-1 py-3 px-6 rounded-lg font-semibold transition ${
                  inputType === 'address' 
                    ? 'bg-blue-600 text-white' 
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                Contract Address
              </button>
              <button
                onClick={() => setInputType('upload')}
                className={`flex-1 py-3 px-6 rounded-lg font-semibold transition ${
                  inputType === 'upload' 
                    ? 'bg-blue-600 text-white' 
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                Upload .sol File
              </button>
            </div>
            
            {inputType === 'address' ? (
              <div>
                <label className="block text-sm font-medium mb-2 text-gray-300">
                  Ethereum Contract Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-white"
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium mb-2 text-gray-300">
                  Upload Solidity Contract
                </label>
                <div className="border-2 border-dashed border-gray-600 rounded-lg p-8 text-center hover:border-blue-500 transition cursor-pointer">
                  <input
                    type="file"
                    accept=".sol"
                    onChange={handleFileUpload}
                    className="hidden"
                    id="file-upload"
                  />
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <Upload className="w-12 h-12 mx-auto mb-3 text-gray-400" />
                    <p className="text-gray-300">
                      {file ? file.name : 'Click to upload .sol file'}
                    </p>
                  </label>
                </div>
              </div>
            )}
            
            <button
              onClick={handleScan}
              disabled={loading}
              className="w-full mt-6 py-4 bg-gradient-to-r from-blue-600 to-purple-600 rounded-lg font-bold text-lg hover:from-blue-700 hover:to-purple-700 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Activity className="w-5 h-5 animate-spin" />
                  Scanning Contract...
                </>
              ) : (
                <>
                  <Shield className="w-5 h-5" />
                  Scan Contract
                </>
              )}
            </button>
          </div>
        )}
        
        {/* Results Section */}
        {result && (
          <div className="space-y-6">
            <button
              onClick={() => {
                setResult(null);
                setAddress('');
                setFile(null);
              }}
              className="mb-4 px-6 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition"
            >
              ← New Scan
            </button>
            
            {/* Contract Info */}
            <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
              <h2 className="text-xl font-bold mb-2">Contract Information</h2>
              <div className="text-sm text-gray-400 space-y-1">
                <p><strong>Name:</strong> {result.contract_name}</p>
                {result.contract_address && (
                  <p><strong>Address:</strong> <code className="bg-gray-700 px-2 py-1 rounded">{result.contract_address}</code></p>
                )}
                <p><strong>Scanned:</strong> {new Date(result.timestamp).toLocaleString()}</p>
              </div>
            </div>
            
            {/* Verdict */}
            <VerdictDisplay verdict={result.verdict} score={result.risk_score} />
            
            {/* Risk Analysis Summary */}
            <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
              <h2 className="text-xl font-bold mb-3">Risk Analysis Summary</h2>
              <div className="text-gray-300 leading-relaxed whitespace-pre-line">
                {result.summary.split('\n').map((line, idx) => {
                  // Simple markdown rendering for bold and headers
                  if (line.startsWith('## ')) {
                    return <h3 key={idx} className="text-lg font-bold mt-4 mb-2 text-white">{line.replace('## ', '')}</h3>;
                  }
                  if (line.startsWith('🚨') || line.startsWith('⚠️') || line.startsWith('⚡') || line.startsWith('✅')) {
                    return <p key={idx} className="font-semibold text-base mb-2">{line}</p>;
                  }
                  if (line.includes('**')) {
                    const parts = line.split(/(\*\*.*?\*\*)/g);
                    return (
                      <p key={idx} className="mb-2">
                        {parts.map((part, i) => 
                          part.startsWith('**') && part.endsWith('**') 
                            ? <strong key={i} className="font-bold">{part.slice(2, -2)}</strong>
                            : part
                        )}
                      </p>
                    );
                  }
                  if (line.trim() === '---') {
                    return <hr key={idx} className="my-4 border-gray-600" />;
                  }
                  if (line.startsWith('•')) {
                    return <p key={idx} className="ml-4 mb-1">{line}</p>;
                  }
                  return <p key={idx} className="mb-2">{line}</p>;
                })}
              </div>
            </div>
            
            {/* Findings */}
            <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
              <h2 className="text-xl font-bold mb-4">
                Detected Issues ({result.findings.length})
              </h2>
              
              {result.findings.length === 0 ? (
                <p className="text-gray-400">No major issues detected in static analysis.</p>
              ) : (
                <div className="space-y-4">
                  {result.findings.map((finding, idx) => (
                    <div key={idx} className="bg-gray-700 rounded-lg p-4 border border-gray-600">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <SeverityBadge severity={finding.severity} />
                            <span className="text-xs text-gray-400">{finding.category}</span>
                          </div>
                          <h3 className="font-semibold text-lg">{finding.title}</h3>
                        </div>
                      </div>
                      <p className="text-gray-300 text-sm mb-2">{finding.description}</p>
                      {finding.code_snippet && (
                        <div className="mt-2">
                          <code className="block bg-gray-900 px-3 py-2 rounded text-xs text-green-400 overflow-x-auto">
                            {finding.code_snippet}
                          </code>
                          {finding.line_number && (
                            <span className="text-xs text-gray-500 mt-1 block">
                              Line {finding.line_number}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            {/* Disclaimer */}
            <div className="bg-yellow-900 bg-opacity-20 border border-yellow-700 rounded-lg p-4 text-sm text-yellow-200">
              <strong>⚠️ Disclaimer:</strong> This is an automated POC tool. Results should not be considered financial advice. 
              Always conduct thorough due diligence and consider professional audits before investing.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
