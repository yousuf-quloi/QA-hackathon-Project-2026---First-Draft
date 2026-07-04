import { useState } from 'react';
import { Search, Calendar, Globe, AlertCircle, CheckCircle2, Clock, Play, FileText, ChevronRight, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { motion } from 'motion/react';
import { Run } from '../types';

interface DashboardProps {
  runs: Run[];
  onSelectRun: (runId: string) => void;
  onNavigateToNewRun: () => void;
}

export default function Dashboard({ runs, onSelectRun, onNavigateToNewRun }: DashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'running' | 'completed' | 'failed'>('all');

  const filteredRuns = runs.filter((run) => {
    const matchesSearch = 
      run.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      run.targetUrl.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || run.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (run: Run) => {
    switch (run.status) {
      case 'completed':
        if (run.report) {
          const verdict = run.report.overallVerdict;
          if (verdict === 'pass') {
            return (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full shadow-sm">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                Passed
              </span>
            );
          } else if (verdict === 'fail') {
            return (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-full shadow-sm">
                <span className="w-1.5 h-1.5 bg-red-500 rounded-full" />
                Failed Verdict
              </span>
            );
          } else if (verdict === 'partial') {
            return (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full shadow-sm">
                <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
                Partial Pass
              </span>
            );
          }
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full">
            <CheckCircle2 size={12} className="text-emerald-500" />
            Completed
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-full">
            <AlertCircle size={12} className="text-red-500" />
            Failed Run
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-full animate-pulse">
            <Clock size={12} className="text-blue-500 animate-spin" />
            Running...
          </span>
        );
      case 'checklist_ready':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full">
            <CheckCircle2 size={12} className="text-indigo-500" />
            Ready to Test
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-full">
            <FileText size={12} className="text-slate-400" />
            Draft
          </span>
        );
    }
  };

  const formatDate = (dateString: string) => {
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateString;
    }
  };

  // Stats calculations
  const totalCount = runs.length;
  const completedCount = runs.filter(r => r.status === 'completed').length;
  const passCount = runs.filter(r => r.status === 'completed' && r.report?.overallVerdict === 'pass').length;
  const passRate = completedCount > 0 ? Math.round((passCount / completedCount) * 100) : 0;

  const runsWithConfidence = runs.filter(r => r.report && typeof r.report.confidenceScore === 'number');
  const avgConfidence = runsWithConfidence.length > 0
    ? Math.round(runsWithConfidence.reduce((sum, r) => sum + (r.report?.confidenceScore || 0), 0) / runsWithConfidence.length)
    : 0;

  // Simple requirement coverage logic
  const getUniqueRequirements = () => {
    const map = new Map<string, { type: 'document' | 'instructions', label: string, runs: Run[] }>();
    runs.forEach(run => {
      if (run.documentFilename && run.documentFilename.trim()) {
        const key = `doc:${run.documentFilename.trim()}`;
        if (!map.has(key)) {
          map.set(key, { type: 'document', label: run.documentFilename, runs: [] });
        }
        map.get(key)!.runs.push(run);
      } else if (run.instructionsText && run.instructionsText.trim()) {
        const text = run.instructionsText.trim();
        const key = `text:${text}`;
        const shortLabel = text.length > 35 ? text.substring(0, 35) + '...' : text;
        if (!map.has(key)) {
          map.set(key, { type: 'instructions', label: shortLabel, runs: [] });
        }
        map.get(key)!.runs.push(run);
      }
    });
    return Array.from(map.values());
  };

  const reqs = getUniqueRequirements();
  const totalReqsCount = reqs.length;
  const coveredReqsCount = reqs.filter(req => req.runs.some(r => r.status === 'completed')).length;
  const coveragePercent = totalReqsCount > 0 ? Math.round((coveredReqsCount / totalReqsCount) * 100) : 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4" id="dashboard-container">
      {/* Top Stat Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        {/* Card 1: Total QA Runs */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-slate-900" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total QA Runs</p>
            <div className="p-2 bg-slate-50 text-slate-700 rounded-xl group-hover:bg-slate-100 transition duration-200">
              <FileText size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{totalCount}</span>
            <span className="text-xs font-medium px-2 py-0.5 bg-slate-50 text-slate-600 border border-slate-150 rounded-md">
              Total runs logged
            </span>
          </div>
        </div>

        {/* Card 2: Pass Rate */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-emerald-500" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Pass Rate</p>
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl group-hover:bg-emerald-100 transition duration-200">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{passRate}%</span>
            <span className="text-xs font-medium px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-md">
              {passCount} passed of {completedCount}
            </span>
          </div>
        </div>

        {/* Card 3: Average Confidence */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-indigo-500" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Avg Confidence</p>
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-xl group-hover:bg-indigo-100 transition duration-200">
              <ShieldCheck size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{avgConfidence}%</span>
            <span className="text-xs font-medium px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md font-mono">
              Confidence Score
            </span>
          </div>
        </div>

        {/* Card 4: Coverage Indicator */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-500" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Scenario Coverage</p>
            <div className="p-2 bg-blue-50 text-blue-700 rounded-xl group-hover:bg-blue-100 transition duration-200">
              <FileSpreadsheet size={16} />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-extrabold text-slate-900">{coveredReqsCount}<span className="text-base font-normal text-slate-400">/{totalReqsCount}</span></span>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                {coveragePercent}% Verified
              </span>
            </div>
            {/* Visual Mini Progress Bar */}
            <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2">
              <div 
                className="bg-blue-600 h-1.5 rounded-full transition-all duration-500" 
                style={{ width: `${coveragePercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Filter / Table Board */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Controls Bar */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search runs by title or target URL..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl text-sm transition outline-none"
              id="search-runs-input"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto self-start sm:self-auto pb-1 sm:pb-0">
            <span className="text-xs font-semibold text-slate-400 mr-1 shrink-0">Filter:</span>
            {(['all', 'draft', 'running', 'completed', 'failed'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border capitalize shrink-0 transition ${
                  statusFilter === status
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                }`}
                id={`status-filter-${status}`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Runs List Table */}
        {filteredRuns.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" id="runs-table">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-xs font-bold uppercase tracking-wider">
                  <th className="px-6 py-3.5 font-semibold">Test Run Details</th>
                  <th className="px-6 py-3.5 font-semibold hidden md:table-cell">Target URL</th>
                  <th className="px-6 py-3.5 font-semibold text-center">Status</th>
                  <th className="px-6 py-3.5 font-semibold hidden sm:table-cell text-right">Created At</th>
                  <th className="w-10 px-6 py-3.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRuns.map((run, index) => (
                  <tr
                    key={run._id}
                    onClick={() => onSelectRun(run._id)}
                    className="hover:bg-slate-50/70 cursor-pointer transition group"
                    id={`run-row-${run._id}`}
                  >
                    <td className="px-6 py-4.5">
                      <div className="flex items-start gap-3">
                        <div className="p-2.5 bg-slate-100 rounded-xl group-hover:bg-indigo-50 group-hover:text-indigo-600 text-slate-500 transition mt-0.5">
                          <FileText size={18} />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800 text-sm group-hover:text-indigo-600 transition">
                            {run.title}
                          </p>
                          <span className="md:hidden text-xs text-slate-400 flex items-center gap-1 mt-1 font-mono break-all">
                            <Globe size={10} />
                            {run.targetUrl}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4.5 hidden md:table-cell">
                      <span className="text-xs text-slate-500 font-mono break-all inline-flex items-center gap-1 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                        <Globe size={12} className="text-slate-400" />
                        {run.targetUrl}
                      </span>
                    </td>
                    <td className="px-6 py-4.5 text-center">
                      {getStatusBadge(run)}
                    </td>
                    <td className="px-6 py-4.5 hidden sm:table-cell text-right text-xs text-slate-400 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} />
                        {formatDate(run.createdAt)}
                      </span>
                    </td>
                    <td className="px-6 py-4.5 text-right text-slate-300 group-hover:text-indigo-500 transition">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center" id="empty-runs-state">
            <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Search size={28} />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No QA runs found</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
              {searchQuery || statusFilter !== 'all'
                ? "Try adjusting your search query or filters to find what you're looking for."
                : "Get started by launching your very first testing run against your web application."}
            </p>
            {!searchQuery && statusFilter === 'all' && (
              <button
                onClick={onNavigateToNewRun}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-sm"
                id="create-first-run-btn"
              >
                <Play size={12} />
                Create a Run
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
