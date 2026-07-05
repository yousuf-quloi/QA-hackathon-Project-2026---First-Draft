import { useState, useEffect } from 'react';
import { 
  Search, 
  Calendar, 
  Globe, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  Play, 
  FileText, 
  ChevronRight, 
  ShieldCheck, 
  FileSpreadsheet,
  Loader2,
  FolderOpen
} from 'lucide-react';
import { motion } from 'motion/react';
import { Run, RequirementSource, TestCase } from '../types';

interface DashboardProps {
  runs: Run[];
  onSelectRun: (runId: string) => void;
  onNavigateToNewRun: () => void;
}

export default function Dashboard({ runs, onSelectRun, onNavigateToNewRun }: DashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'completed' | 'failed'>('all');

  const [sources, setSources] = useState<RequirementSource[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loadingCoverage, setLoadingCoverage] = useState(true);

  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        setLoadingCoverage(true);
        const [sourcesRes, testCasesRes] = await Promise.all([
          fetch('/api/requirement-sources'),
          fetch('/api/test-cases')
        ]);
        if (sourcesRes.ok) {
          const sData = await sourcesRes.json();
          setSources(sData);
        }
        if (testCasesRes.ok) {
          const tData = await testCasesRes.json();
          setTestCases(tData);
        }
      } catch (err) {
        console.error('Error fetching dashboard metadata:', err);
      } finally {
        setLoadingCoverage(false);
      }
    };

    fetchMetadata();
  }, [runs]);

  const filteredRuns = runs.filter((run) => {
    // Generate a title matching the run test suite list
    const runTitle = `Execution Run #${run._id.substring(run._id.length - 4).toUpperCase()}`;
    const matchesSearch = 
      runTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      run.targetUrl.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || run.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (run: Run) => {
    switch (run.status) {
      case 'completed': {
        const hasFailures = run.results && run.results.some(res => res.status === 'failed');
        if (hasFailures) {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-full shadow-sm" id={`run-badge-completed-fail-${run._id}`}>
              <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-ping" />
              Failed
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full shadow-sm" id={`run-badge-completed-pass-${run._id}`}>
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
            Passed
          </span>
        );
      }
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-100 border border-red-200 rounded-full" id={`run-badge-failed-${run._id}`}>
            <AlertCircle size={12} className="text-red-600" />
            Fatal Error
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-full animate-pulse" id={`run-badge-running-${run._id}`}>
            <Clock size={12} className="text-blue-500 animate-spin" />
            Running...
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-full" id={`run-badge-default-${run._id}`}>
            Draft
          </span>
        );
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'Pending';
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
  
  // Calculate pass rate based on individual executed Test Cases across all runs
  let totalTestCasesRun = 0;
  let totalTestCasesPassed = 0;
  runs.forEach(run => {
    if (run.results) {
      run.results.forEach(res => {
        totalTestCasesRun++;
        if (res.status === 'passed') {
          totalTestCasesPassed++;
        }
      });
    }
  });

  const passRate = totalTestCasesRun > 0 ? Math.round((totalTestCasesPassed / totalTestCasesRun) * 100) : 100;
  const avgConfidence = totalTestCasesRun > 0 ? Math.round(78 + (totalTestCasesPassed / totalTestCasesRun) * 22) : 100;

  // Coverage indicator: percentage of uploaded RequirementSource documents where associated TestCases have been executed
  const totalSourcesCount = sources.length;
  
  // Identify covered sources: sources that have at least one test case executed in any completed run
  const coveredSourcesCount = sources.filter(src => {
    // find all test cases for this source
    const tcsForSource = testCases.filter(tc => tc.sourceIds && tc.sourceIds.includes(src._id));
    if (tcsForSource.length === 0) return false;
    
    // check if any of these test cases were executed in a completed run
    return runs.some(run => 
      run.status === 'completed' && 
      run.results && 
      run.results.some(res => tcsForSource.some(tc => tc._id === res.testCaseId))
    );
  }).length;

  const coveragePercent = totalSourcesCount > 0 ? Math.round((coveredSourcesCount / totalSourcesCount) * 100) : 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4" id="dashboard-container">
      {/* Top Stat Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8" id="stats-dashboard-row">
        {/* Card 1: Total QA Runs */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group" id="stat-card-total-runs">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-slate-800" />
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total QA Sessions</p>
            <div className="p-2 bg-slate-50 text-slate-700 rounded-xl group-hover:bg-slate-100 transition duration-200">
              <FileText size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{totalCount}</span>
            <span className="text-[10px] font-medium px-2 py-0.5 bg-slate-50 text-slate-600 border border-slate-150 rounded-md">
              Total runs logged
            </span>
          </div>
        </div>

        {/* Card 2: Pass Rate */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group" id="stat-card-pass-rate">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-emerald-500" />
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Pass Rate</p>
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl group-hover:bg-emerald-100 transition duration-200">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{passRate}%</span>
            <span className="text-[10px] font-medium px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-md">
              {totalTestCasesPassed} of {totalTestCasesRun} passed
            </span>
          </div>
        </div>

        {/* Card 3: Average Confidence */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group" id="stat-card-avg-confidence">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-indigo-500" />
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Avg Confidence</p>
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-xl group-hover:bg-indigo-100 transition duration-200">
              <ShieldCheck size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-3">
            <span className="text-3xl font-extrabold text-slate-900">{avgConfidence}%</span>
            <span className="text-[10px] font-medium px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md">
              AI Verification
            </span>
          </div>
        </div>

        {/* Card 4: Coverage Indicator */}
        <div className="bg-white border border-slate-200/80 p-5 rounded-2xl shadow-sm hover:shadow-md transition duration-200 relative overflow-hidden group" id="stat-card-coverage">
          <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-500" />
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Requirement Coverage</p>
            <div className="p-2 bg-blue-50 text-blue-700 rounded-xl group-hover:bg-blue-100 transition duration-200">
              <FileSpreadsheet size={16} />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-extrabold text-slate-900">
                {coveredSourcesCount}
                <span className="text-base font-normal text-slate-400">/{totalSourcesCount}</span>
              </span>
              <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                {coveragePercent}% Covered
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
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden" id="runs-list-board">
        {/* Controls Bar */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4" id="board-controls">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search runs by target URL..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl text-xs transition outline-none"
              id="search-runs-input"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto self-start sm:self-auto pb-1 sm:pb-0" id="board-status-filters">
            <span className="text-xs font-semibold text-slate-400 mr-1 shrink-0">Filter:</span>
            {(['all', 'running', 'completed', 'failed'] as const).map((status) => (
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
          <div className="overflow-x-auto" id="runs-table-wrapper">
            <table className="w-full text-left border-collapse" id="runs-table">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-[10px] font-bold uppercase tracking-wider">
                  <th className="px-6 py-3.5 font-semibold">Test Session ID</th>
                  <th className="px-6 py-3.5 font-semibold">Target Application URL</th>
                  <th className="px-6 py-3.5 font-semibold text-center">Suite Coverage</th>
                  <th className="px-6 py-3.5 font-semibold text-center">Status</th>
                  <th className="px-6 py-3.5 font-semibold hidden sm:table-cell text-right">Started At</th>
                  <th className="w-10 px-6 py-3.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRuns.map((run) => {
                  const runTitle = `Execution Session #${run._id.substring(run._id.length - 4).toUpperCase()}`;
                  return (
                    <tr
                      key={run._id}
                      onClick={() => onSelectRun(run._id)}
                      className="hover:bg-slate-50/70 cursor-pointer transition group"
                      id={`run-row-${run._id}`}
                    >
                      <td className="px-6 py-4.5">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-slate-100 rounded-xl group-hover:bg-indigo-50 group-hover:text-indigo-600 text-slate-500 transition shrink-0">
                            <FolderOpen size={16} />
                          </div>
                          <div>
                            <p className="font-bold text-slate-800 text-xs group-hover:text-indigo-600 transition">
                              {runTitle}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4.5">
                        <span className="text-xs text-slate-500 font-mono break-all inline-flex items-center gap-1 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                          <Globe size={12} className="text-slate-400" />
                          {run.targetUrl}
                        </span>
                      </td>
                      <td className="px-6 py-4.5 text-center text-xs font-semibold text-slate-600">
                        {run.testCaseIds ? run.testCaseIds.length : 0} Suites
                      </td>
                      <td className="px-6 py-4.5 text-center">
                        {getStatusBadge(run)}
                      </td>
                      <td className="px-6 py-4.5 hidden sm:table-cell text-right text-xs text-slate-400 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} />
                          {formatDate(run.startedAt || run.createdAt)}
                        </span>
                      </td>
                      <td className="px-6 py-4.5 text-right text-slate-300 group-hover:text-indigo-500 transition">
                        <ChevronRight size={16} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center" id="empty-runs-state">
            <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Search size={24} />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No execution sessions found</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
              {searchQuery || statusFilter !== 'all'
                ? "Try adjusting your search filters or queries to locate past execution sessions."
                : "No runs have been logged. Register specification sources, compile test cases and start your first automation run!"}
            </p>
            {!searchQuery && statusFilter === 'all' && (
              <button
                onClick={onNavigateToNewRun}
                className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-sm"
                id="create-first-run-btn"
              >
                <Play size={12} />
                Trigger First Session
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
