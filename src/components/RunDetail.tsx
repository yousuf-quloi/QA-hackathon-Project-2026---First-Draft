import { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  ExternalLink, 
  Check, 
  Copy, 
  Database, 
  Terminal, 
  Globe, 
  Lock, 
  User, 
  Calendar,
  FileText,
  AlertCircle,
  Code,
  CheckCircle2,
  Info,
  AlertTriangle,
  Clock,
  Activity,
  Eye,
  ChevronDown,
  ChevronRight,
  FolderOpen
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io } from 'socket.io-client';
import { Run, TestCase } from '../types';

interface RunDetailProps {
  runId: string;
  onBack: () => void;
}

export default function RunDetail({ runId, onBack }: RunDetailProps) {
  const [run, setRun] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [enlargedScreenshot, setEnlargedScreenshot] = useState<string | null>(null);
  const [expandedTestCases, setExpandedTestCases] = useState<Record<string, boolean>>({});

  const fetchRunDetails = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/runs/${runId}`, { credentials: 'include' });
      if (!res.ok) {
        throw new Error('Failed to retrieve run record details.');
      }
      const data = await res.json();
      setRun(data);
      
      // Expand all test cases by default
      if (data.testCases) {
        const expansions: Record<string, boolean> = {};
        data.testCases.forEach((tc: any) => {
          expansions[tc._id] = true;
        });
        setExpandedTestCases(expansions);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to retrieve run details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRunDetails();
  }, [runId]);

  // Real-time updates via Socket.io
  useEffect(() => {
    const socket = io();

    socket.emit('join', runId);

    socket.on('connect', () => {
      console.log(`[Socket.io] Connected successfully for run detail ${runId}`);
    });

    socket.on('run_updated', (updatedRun: Run) => {
      if (updatedRun._id === runId) {
        setRun(updatedRun);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [runId]);

  // Polling fallback
  useEffect(() => {
    if (!run || run.status !== 'running') return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/runs/${runId}`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          setRun(data);
        }
      } catch (err) {
        console.error('[Polling Fallback] Error fetching run details:', err);
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [runId, run?.status]);

  const handleCopy = () => {
    if (!run) return;
    navigator.clipboard.writeText(JSON.stringify(run, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleExpandTestCase = (id: string) => {
    setExpandedTestCases(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'passed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={10} />
            Passed
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-red-50 text-red-700 border border-red-200">
            <AlertCircle size={10} />
            Failed
          </span>
        );
      case 'blocked':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
            <AlertTriangle size={10} />
            Blocked
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200 animate-pulse">
            <Clock size={10} className="animate-spin" />
            Executing...
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-600 border border-slate-200">
            Pending
          </span>
        );
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'Pending';
    try {
      return new Date(dateString).toLocaleString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return dateString;
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 py-12 text-center" id="run-detail-loading">
        <span className="inline-block w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4" />
        <p className="text-xs font-semibold text-slate-600">Retrieving run record history...</p>
      </div>
    );
  }

  if (error || !run) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 py-12 text-center" id="run-detail-error">
        <div className="w-14 h-14 bg-red-50 border border-red-100 rounded-2xl flex items-center justify-center mx-auto mb-4 text-red-500">
          <Database size={24} />
        </div>
        <h3 className="text-sm font-bold text-slate-800">Unable to load Run record</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">{error || 'Run details missing.'}</p>
        <button
          onClick={onBack}
          className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold rounded-xl transition"
          id="err-back-to-dashboard-btn"
        >
          <ArrowLeft size={14} />
          Back to Dashboard
        </button>
      </div>
    );
  }

  // Calculate high level execution statistics
  const totalTestCases = run.testCases ? run.testCases.length : 0;
  const completedTestCases = run.results ? run.results.filter((r: any) => r.status !== 'not_run' && r.status !== 'running').length : 0;
  const progressPercent = totalTestCases > 0 ? Math.round((completedTestCases / totalTestCases) * 100) : 0;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4" id="run-detail-container">
      {/* Navigation Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl transition shadow-sm"
          id="back-to-dashboard-btn"
        >
          <ArrowLeft size={14} />
          Back to Dashboard
        </button>
        <span className="text-[10px] text-slate-400 font-mono bg-slate-100 border border-slate-200 px-3 py-1 rounded-full">
          Session Token: {run._id.toUpperCase()}
        </span>
      </div>

      {/* Title & Status Panel */}
      <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm mb-6" id="run-title-card">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-extrabold text-slate-800" id="detail-run-title">
                Session Execution Run #{run._id.substring(run._id.length - 4).toUpperCase()}
              </h2>
              <span className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold border rounded-full capitalize ${
                run.status === 'completed' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                run.status === 'failed' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-blue-50 text-blue-700 border-blue-200 animate-pulse'
              }`} id="detail-run-status">
                {run.status === 'completed' && 'Completed'}
                {run.status === 'failed' && 'Execution Failed'}
                {run.status === 'running' && 'Active Run'}
              </span>
            </div>
            
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 mt-2 font-semibold">
              <span className="flex items-center gap-1">
                <Calendar size={13} />
                Started: {formatDate(run.startedAt || run.createdAt)}
              </span>
              {run.completedAt && (
                <span className="flex items-center gap-1">
                  <CheckCircle2 size={13} className="text-emerald-500" />
                  Completed: {formatDate(run.completedAt)}
                </span>
              )}
              <a 
                href={run.targetUrl.startsWith('http') ? run.targetUrl : `https://${run.targetUrl}`}
                target="_blank" 
                rel="noreferrer" 
                className="flex items-center gap-1 text-indigo-600 hover:underline font-mono text-[11px]"
              >
                <Globe size={13} />
                Target App URL: {run.targetUrl}
                <ExternalLink size={10} />
              </a>
            </div>
          </div>
        </div>

        {/* Credentials Security block */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Lock size={12} className="text-slate-400" />
            Credentials Protection: 
            {run.hasCredentials ? (
              <span className="ml-1 text-emerald-600 font-semibold bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded">AES-256 Secured Vault</span>
            ) : (
              <span className="ml-1 text-slate-400 italic">None provided</span>
            )}
          </span>
          <span className="font-semibold text-slate-700">Total Suites: {totalTestCases}</span>
        </div>
      </div>

      {/* Execution Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm mb-6" id="run-progress-tracker">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <Activity className="text-indigo-600 animate-pulse" size={16} />
            <span className="text-xs font-bold text-slate-800">Total Suites Execution Progress</span>
          </div>
          <span className="text-xs font-mono font-bold text-indigo-600">
            {completedTestCases} / {totalTestCases} Test Cases ({progressPercent}%)
          </span>
        </div>
        <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-150">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className="bg-indigo-600 h-full rounded-full"
          />
        </div>
      </div>

      {/* Main Suite Execution Timeline */}
      <div className="space-y-6" id="suite-execution-timeline">
        <div className="border-b border-slate-200 pb-2">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
            <Terminal size={14} />
            Play-by-Play Verification Timeline
          </h3>
        </div>

        {(!run.testCases || run.testCases.length === 0) ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200" id="no-test-cases-warning">
            <Info size={32} className="text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-500 font-semibold">No test cases are mapped to this execution session.</p>
          </div>
        ) : (
          <div className="space-y-4" id="testcases-detail-list">
            {run.testCases.map((tc: any) => {
              const isExpanded = expandedTestCases[tc._id] !== false;
              
              // Find matching execution results for this test case
              const executionResult = run.results ? run.results.find((res: any) => res.testCaseId === tc._id) : null;
              const tcStatus = executionResult ? executionResult.status : 'not_run';
              const executedSteps = executionResult ? executionResult.steps || [] : [];

              return (
                <div key={tc._id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm" id={`tc-group-${tc._id}`}>
                  {/* Test Case Header Block */}
                  <div 
                    onClick={() => toggleExpandTestCase(tc._id)}
                    className="p-5 border-b border-slate-150 bg-slate-50/50 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className="text-slate-400">
                        {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <FolderOpen size={16} className="text-indigo-600 shrink-0" />
                        <h4 className="font-bold text-xs text-slate-800">{tc.title}</h4>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-bold text-slate-400 font-mono">
                        {executedSteps.length} / {tc.steps ? tc.steps.length : 0} Steps
                      </span>
                      {getStatusBadge(tcStatus)}
                    </div>
                  </div>

                  {/* Test Case Steps Drawer */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: 'auto' }}
                        exit={{ height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-6 space-y-4 bg-white" id={`tc-content-${tc._id}`}>
                          {/* Map both compiled template steps and executed steps */}
                          {(tc.steps || []).map((step: any, sIdx: number) => {
                            // Find executed step info if available
                            const executedStep = executedSteps.find((es: any) => es.stepNumber === step.stepNumber);
                            
                            const isExecuted = !!executedStep;
                            const stepStatus = executedStep ? executedStep.status : 'pending';
                            const screenshot = executedStep ? executedStep.screenshotRef : null;
                            const aiNote = executedStep ? executedStep.aiNote : null;

                            const isStepSuccess = stepStatus === 'success' || stepStatus === 'passed';
                            const isStepFailure = stepStatus === 'failed' || stepStatus === 'blocked' || stepStatus === 'failure';

                            return (
                              <div key={sIdx} className={`relative pl-8 border-l-2 ${
                                isStepSuccess ? 'border-emerald-500' :
                                isStepFailure ? 'border-red-500' : 'border-slate-150'
                              } pb-4 last:pb-0`}>
                                
                                {/* Step Icon */}
                                <span className={`absolute -left-[11px] top-0.5 h-5 w-5 rounded-full border-4 border-white flex items-center justify-center shadow-sm text-white text-[9px] ${
                                  isStepSuccess ? 'bg-emerald-500' :
                                  isStepFailure ? 'bg-red-500' : 'bg-slate-300'
                                }`}>
                                  {isStepSuccess && <Check size={8} strokeWidth={3} />}
                                  {isStepFailure && <AlertCircle size={8} strokeWidth={3} />}
                                  {!isExecuted && <Clock size={8} />}
                                </span>

                                <div className="bg-slate-50/60 border border-slate-150 rounded-xl p-4">
                                  <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <span className="text-[10px] font-bold text-slate-700 flex items-center gap-1.5">
                                      <span className="font-mono bg-slate-200/50 px-1.5 py-0.5 rounded text-[10px]">
                                        Step {step.stepNumber}
                                      </span>
                                      <span className="uppercase text-[9px] font-mono font-bold text-indigo-600 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">
                                        {step.actionType}
                                      </span>
                                      {step.targetHint && (
                                        <span className="text-slate-400 font-mono text-[10px]">({step.targetHint})</span>
                                      )}
                                    </span>
                                    <span className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded ${
                                      isStepSuccess ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                                      isStepFailure ? 'bg-red-50 text-red-700 border border-red-100' : 'bg-slate-100 text-slate-500'
                                    }`}>
                                      {stepStatus}
                                    </span>
                                  </div>

                                  <p className="text-xs text-slate-700 font-semibold leading-relaxed break-words">{step.description}</p>
                                  <p className="text-[11px] text-slate-400 mt-1"><span className="font-bold text-slate-500">Expected:</span> {step.expectedOutcome}</p>

                                  {/* AI Observation Note */}
                                  {aiNote && (
                                    <div className="mt-3 bg-indigo-50/30 border border-indigo-100/50 rounded-lg p-2.5 flex items-start gap-2 text-[10px] text-slate-600">
                                      <span className="inline-block px-1.5 py-0.5 bg-indigo-600 text-white rounded font-bold text-[8px] uppercase tracking-wider shrink-0 mt-0.5">AI NOTE</span>
                                      <p className="leading-relaxed">{aiNote}</p>
                                    </div>
                                  )}

                                  {/* Step screenshot */}
                                  {screenshot && (
                                    <div className="mt-3">
                                      <div 
                                        onClick={() => setEnlargedScreenshot(screenshot)}
                                        className="inline-block relative rounded-lg overflow-hidden border border-slate-200 cursor-zoom-in group bg-slate-950 shadow-sm"
                                      >
                                        <img 
                                          src={screenshot} 
                                          alt={`Screenshot Step ${step.stepNumber}`}
                                          referrerPolicy="no-referrer"
                                          className="h-16 w-28 object-cover group-hover:opacity-85 transition"
                                        />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition text-white">
                                          <Eye size={14} />
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Enlarged Screenshot Modal popup */}
      {enlargedScreenshot && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => setEnlargedScreenshot(null)}
        >
          <div className="relative max-w-4xl max-h-[85vh] overflow-hidden bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-1">
            <button 
              onClick={() => setEnlargedScreenshot(null)}
              className="absolute top-3 right-3 text-white bg-slate-950/60 hover:bg-slate-950/80 rounded-full p-2 transition z-10"
            >
              <span className="block h-4 w-4 text-xs font-bold leading-none">✕</span>
            </button>
            <img 
              src={enlargedScreenshot} 
              alt="Enlarged screenshot" 
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[80vh] object-contain mx-auto"
            />
          </div>
        </div>
      )}

      {/* Raw Database Schema JSON log window */}
      <div className="bg-slate-900 border border-slate-850 rounded-2xl overflow-hidden shadow-md mt-8">
        <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-850 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            </div>
            <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5 pl-2 border-l border-slate-800">
              <Database size={13} className="text-emerald-400" />
              database_record.json
            </span>
          </div>

          <button
            onClick={handleCopy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold border rounded-lg transition ${
              copied 
                ? 'bg-emerald-950/40 border-emerald-900 text-emerald-400' 
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white'
            }`}
            id="copy-json-btn"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied!' : 'Copy Schema JSON'}
          </button>
        </div>

        <div className="p-5 overflow-x-auto max-h-[350px]" id="json-code-container">
          <pre className="text-xs font-mono text-emerald-400 leading-relaxed whitespace-pre" id="json-raw-data">
            {JSON.stringify(run, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
