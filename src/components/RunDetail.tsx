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
  Trash2,
  Plus,
  Play,
  Brain,
  AlertCircle,
  Code,
  CheckCircle2,
  Settings,
  HelpCircle,
  Info,
  AlertTriangle,
  Clock,
  Activity,
  Eye
} from 'lucide-react';
import { motion } from 'motion/react';
import { io } from 'socket.io-client';
import { Run, QAStep } from '../types';

interface RunDetailProps {
  runId: string;
  onBack: () => void;
}

export default function RunDetail({ runId, onBack }: RunDetailProps) {
  const [run, setRun] = useState<Run | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Checklist states
  const [generatingChecklist, setGeneratingChecklist] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [editedChecklist, setEditedChecklist] = useState<QAStep[]>([]);
  const [isMockAI, setIsMockAI] = useState(false);
  const [exactRequestFormat, setExactRequestFormat] = useState<any>(null);
  const [showDeveloperPanel, setShowDeveloperPanel] = useState(true);
  const [isStartingRun, setIsStartingRun] = useState(false);
  const [startRunError, setStartRunError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'report' | 'execution'>('report');
  const [enlargedScreenshot, setEnlargedScreenshot] = useState<string | null>(null);

  const fetchRunDetails = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/runs/${runId}`, { credentials: 'include' });
      if (!res.ok) {
        let errMsg = 'Failed to load run details. It might have been deleted or doesn\'t exist.';
        try {
          const contentType = res.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errData = await res.json();
            errMsg = errData.error || errData.details || errMsg;
          } else {
            const txt = await res.text();
            if (txt && !txt.trim().startsWith('<')) {
              errMsg = txt;
            }
          }
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      let data;
      const rawText = await res.text();
      try {
        data = JSON.parse(rawText);
      } catch (parseErr: any) {
        const contentType = res.headers.get('content-type') || 'unknown';
        console.error('Failed to parse server response as JSON. Raw body:', rawText);
        throw new Error(
          `Server returned a non-JSON response of type "${contentType}" (Status ${res.status}).\n` +
          `Raw response preview: ${rawText.substring(0, 300)}`
        );
      }

      setRun(data);
      if (data.generatedChecklist && data.generatedChecklist.length > 0) {
        setEditedChecklist(data.generatedChecklist);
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

  useEffect(() => {
    if (run) {
      if (run.status === 'running') {
        setActiveTab('execution');
      } else if (run.report) {
        setActiveTab('report');
      } else {
        setActiveTab('execution');
      }
    }
  }, [run?.status, !!run?.report]);

  // Real-time updates via Socket.io
  useEffect(() => {
    const socket = io();

    // Join room for this specific run
    socket.emit('join', runId);

    socket.on('connect', () => {
      console.log(`[Socket.io] Connected successfully for run ${runId}`);
    });

    socket.on('connect_error', (err) => {
      console.warn(`[Socket.io] Connection error for run ${runId}:`, err);
    });

    // Listen for progress updates
    socket.on('run_updated', (updatedRun: Run) => {
      if (updatedRun._id === runId) {
        setRun(updatedRun);
        if (updatedRun.generatedChecklist && updatedRun.generatedChecklist.length > 0) {
          setEditedChecklist(updatedRun.generatedChecklist);
        }
      }
    });

    socket.on('step_completed', (data: { runId: string, step: any }) => {
      if (data.runId === runId) {
        setRun((prevRun) => {
          if (!prevRun) return null;
          const exists = prevRun.steps?.some(s => s.id === data.step.id);
          const newSteps = exists 
            ? prevRun.steps.map(s => s.id === data.step.id ? data.step : s)
            : [...(prevRun.steps || []), data.step];
          return {
            ...prevRun,
            steps: newSteps
          };
        });
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [runId]);

  // Robust polling fallback for when the run is executing.
  // This guarantees updates even if Socket.io / WebSockets are blocked by proxies or load balancers.
  useEffect(() => {
    if (!run || run.status !== 'running') return;

    console.log(`[Polling Fallback] Activated for run ${runId}`);
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/runs/${runId}`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          // Avoid overwriting editedChecklist if the user has completed edits or status changes
          setRun((prev) => {
            // Keep the previous local state if the new one has fewer steps (prevent race conditions)
            if (prev && prev.steps && data.steps && data.steps.length < prev.steps.length) {
              return prev;
            }
            return data;
          });
          if (data.generatedChecklist && data.generatedChecklist.length > 0) {
            setEditedChecklist(data.generatedChecklist);
          }
        }
      } catch (err) {
        console.error('[Polling Fallback] Error fetching run details:', err);
      }
    }, 2500); // Poll every 2.5 seconds during execution

    return () => {
      console.log(`[Polling Fallback] Deactivated for run ${runId}`);
      clearInterval(interval);
    };
  }, [runId, run?.status]);

  // Auto-trigger checklist generation when run is in 'draft' status
  useEffect(() => {
    if (run && run.status === 'draft' && !generatingChecklist) {
      const triggerGeneration = async () => {
        try {
          setGeneratingChecklist(true);
          setGenerationError(null);
          const res = await fetch(`/api/runs/${runId}/generate-checklist`, {
            method: 'POST',
            credentials: 'include'
          });
          if (!res.ok) {
            let errMsg = 'Checklist generator failed.';
            try {
              const contentType = res.headers.get('content-type');
              if (contentType && contentType.includes('application/json')) {
                const errData = await res.json();
                errMsg = errData.details || errData.error || errMsg;
              } else {
                errMsg = await res.text() || errMsg;
              }
            } catch {
              // ignore
            }
            throw new Error(errMsg);
          }
          let data;
          const rawText = await res.text();
          try {
            data = JSON.parse(rawText);
          } catch (parseErr: any) {
            const contentType = res.headers.get('content-type') || 'unknown';
            console.error('Failed to parse server response as JSON. Raw body:', rawText);
            throw new Error(
              `Server returned a non-JSON response of type "${contentType}" during checklist generation (Status ${res.status}).\n` +
              `Raw response preview: ${rawText.substring(0, 300)}`
            );
          }

          if (data && data.success && data.run) {
            setRun(data.run);
            setEditedChecklist(data.run.generatedChecklist || []);
            setIsMockAI(data.isMockAI);
            setExactRequestFormat(data.exactRequestFormatUsed);
          } else {
            throw new Error('Returned response did not contain a valid run checklist.');
          }
        } catch (err: any) {
          console.error(err);
          setGenerationError(err.message || 'An error occurred during checklist generation.');
        } finally {
          setGeneratingChecklist(false);
        }
      };

      triggerGeneration();
    }
  }, [run, runId]);

  const handleCopy = () => {
    if (!run) return;
    navigator.clipboard.writeText(JSON.stringify(run, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Checklist Edit Operations
  const handleUpdateStepField = (index: number, field: keyof QAStep, value: any) => {
    const updated = [...editedChecklist];
    updated[index] = {
      ...updated[index],
      [field]: value
    };
    setEditedChecklist(updated);
  };

  const handleAddStep = () => {
    const nextStepNumber = editedChecklist.length > 0 
      ? Math.max(...editedChecklist.map(s => s.stepNumber)) + 1 
      : 1;
    
    const newStep: QAStep = {
      stepNumber: nextStepNumber,
      description: '',
      actionType: 'click',
      targetHint: '',
      expectedOutcome: ''
    };
    setEditedChecklist([...editedChecklist, newStep]);
  };

  const handleDeleteStep = (indexToDelete: number) => {
    const filtered = editedChecklist.filter((_, idx) => idx !== indexToDelete);
    // Renumber sequential steps
    const renumbered = filtered.map((step, idx) => ({
      ...step,
      stepNumber: idx + 1
    }));
    setEditedChecklist(renumbered);
  };

  const handleStartRun = async () => {
    try {
      setIsStartingRun(true);
      setStartRunError(null);
      
      // 1. Save checklist edits first
      const saveRes = await fetch(`/api/runs/${runId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          generatedChecklist: editedChecklist
        }),
        credentials: 'include'
      });

      if (!saveRes.ok) {
        throw new Error('Failed to save checklist modifications.');
      }

      // 2. Call the dedicated start endpoint to execute the browser automation run in the background
      const startRes = await fetch(`/api/runs/${runId}/start`, {
        method: 'POST',
        credentials: 'include'
      });

      if (!startRes.ok) {
        let errMsg = 'Failed to trigger background automation execution.';
        try {
          const contentType = startRes.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errData = await startRes.json();
            errMsg = errData.error || errData.details || errMsg;
          } else {
            errMsg = await startRes.text() || errMsg;
          }
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      let startData;
      const startRawText = await startRes.text();
      try {
        startData = JSON.parse(startRawText);
      } catch (parseErr: any) {
        const contentType = startRes.headers.get('content-type') || 'unknown';
        console.error('Failed to parse server response as JSON. Raw body:', startRawText);
        throw new Error(
          `Server returned a non-JSON response of type "${contentType}" when starting run (Status ${startRes.status}).\n` +
          `Raw response preview: ${startRawText.substring(0, 300)}`
        );
      }

      if (startData && startData.run) {
        setRun(startData.run);
      }
    } catch (err: any) {
      console.error(err);
      setStartRunError(err.message || 'An error occurred while starting the run.');
    } finally {
      setIsStartingRun(false);
    }
  };

  const getStatusBadgeColor = (status: Run['status']) => {
    switch (status) {
      case 'completed': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'failed': return 'bg-red-50 text-red-700 border-red-200';
      case 'running': return 'bg-blue-50 text-blue-700 border-blue-200 animate-pulse';
      case 'checklist_ready': return 'bg-amber-50 text-amber-700 border-amber-200';
      default: return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const formatDate = (dateString: string) => {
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
        <p className="text-sm font-semibold text-slate-600">Retrieving run records from database...</p>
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

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4" id="run-detail-container">
      {/* Navigation & Action Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl transition shadow-sm"
          id="back-to-dashboard-btn"
        >
          <ArrowLeft size={14} />
          Back to Dashboard
        </button>
        <span className="text-[11px] text-slate-400 font-mono">
          Run ID: {run._id}
        </span>
      </div>

      {/* Main Title & Status Board */}
      <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm mb-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-slate-800" id="detail-run-title">{run.title}</h2>
              <span className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold border rounded-full capitalize ${getStatusBadgeColor(run.status)}`} id="detail-run-status">
                {run.status === 'checklist_ready' ? 'Checklist Ready' : run.status}
              </span>
            </div>
            
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 mt-2 font-medium">
              <span className="flex items-center gap-1">
                <Calendar size={13} />
                Created on {formatDate(run.createdAt)}
              </span>
              <a 
                href={run.targetUrl.startsWith('http') ? run.targetUrl : `https://${run.targetUrl}`}
                target="_blank" 
                rel="noreferrer" 
                className="flex items-center gap-1 text-indigo-600 hover:underline font-mono text-[11px]"
              >
                <Globe size={13} />
                {run.targetUrl}
                <ExternalLink size={10} />
              </a>
            </div>
          </div>
        </div>

        {/* Quick Parameters Panels */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-slate-100">
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-150">
            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mb-2">
              <FileText size={12} /> Supporting Document
            </h4>
            <p className="text-xs font-semibold text-slate-700 truncate">
              {run.documentFilename ? (
                <a 
                  href={`/uploads/${run.documentFilename}`} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="text-indigo-600 hover:underline flex items-center gap-1.5"
                >
                  {run.documentFilename.substring(run.documentFilename.indexOf('-') + 1)}
                  <ExternalLink size={10} />
                </a>
              ) : (
                <span className="text-slate-400 italic">None uploaded</span>
              )}
            </p>
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-150">
            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mb-2">
              <Lock size={12} /> Target Credentials
            </h4>
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              {run.hasCredentials ? (
                <>
                  <User size={11} className="text-slate-400" />
                  <span>Configured</span>
                  <span className="text-[10px] text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-mono font-medium">
                    Protected
                  </span>
                </>
              ) : (
                <span className="text-slate-400 italic">None provided</span>
              )}
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-150">
            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mb-2">
              <Terminal size={12} /> Instructions Length
            </h4>
            <p className="text-xs font-semibold text-slate-700">
              {run.instructionsText?.length || 0} characters
            </p>
          </div>
        </div>
      </div>

      {/* Tab Selector if Report Exists */}
      {run.report && (
        <div className="flex border-b border-slate-200 mb-6 gap-2">
          <button
            onClick={() => setActiveTab('report')}
            className={`px-5 py-3 text-xs font-bold transition-all relative ${
              activeTab === 'report' 
                ? 'text-indigo-600 border-b-2 border-indigo-600 font-extrabold' 
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            QA Evaluation Report
          </button>
          <button
            onClick={() => setActiveTab('execution')}
            className={`px-5 py-3 text-xs font-bold transition-all relative ${
              activeTab === 'execution' 
                ? 'text-indigo-600 border-b-2 border-indigo-600 font-extrabold' 
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Execution Details & Logs ({run.steps?.length || 0})
          </button>
        </div>
      )}

      {(!run.report || activeTab === 'execution') && (
        <>
          {/* Checklist Segment */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-6" id="checklist-editor-segment">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Brain className="text-indigo-600" size={18} />
            <h3 className="font-bold text-sm text-slate-800">
              {run.status === 'draft' || generatingChecklist 
                ? 'Checklist Generation' 
                : run.status === 'checklist_ready' 
                  ? 'Confirm Generated QA Checklist' 
                  : 'QA Testing Checklist'}
            </h3>
          </div>
          {isMockAI && (
            <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
              <AlertCircle size={10} /> Local Heuristic Checklist (Missing API Key)
            </span>
          )}
        </div>

        {/* Loading / Generating State */}
        {generatingChecklist && (
          <div className="p-8 text-center" id="checklist-generating-loader">
            <span className="inline-block w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4" />
            <h4 className="text-sm font-bold text-slate-800">AI Agent is parsing documents...</h4>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
              Claude 3.5 Sonnet is mapping your test path and structuring testing steps into an editable verification checklist.
            </p>
          </div>
        )}

        {/* Generation Error State */}
        {generationError && (
          <div className="p-6 bg-red-50 border border-red-100 rounded-xl m-5 text-xs text-red-800 font-medium flex items-center gap-2">
            <AlertCircle size={16} className="text-red-500 shrink-0" />
            <div>
              <p className="font-semibold text-red-900">Checklist Generation Failed</p>
              <p className="text-red-700 mt-0.5">{generationError}</p>
            </div>
          </div>
        )}

        {/* Editable / Review Checklist Interface (checklist_ready) */}
        {!generatingChecklist && run.status === 'checklist_ready' && (
          <div className="p-6 space-y-6" id="checklist-ready-interface">
            <div className="p-4 bg-indigo-50/50 border border-indigo-100 rounded-xl text-xs text-slate-600 leading-relaxed">
              <p className="font-semibold text-slate-800 flex items-center gap-1 mb-1">
                <Info size={14} className="text-indigo-600" /> Confirm steps before launching execution
              </p>
              Please review the structured steps generated from your requirements document below. You can update descriptions, tweak expected outcomes, select action types, or append new manual steps.
            </div>

            <div className="space-y-4">
              {editedChecklist.map((step, idx) => (
                <div key={idx} className="p-5 border border-slate-200 rounded-xl bg-slate-50/30 hover:border-slate-300 transition relative">
                  {/* Delete Step Button */}
                  <button
                    onClick={() => handleDeleteStep(idx)}
                    className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                    title="Delete Step"
                  >
                    <Trash2 size={15} />
                  </button>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    {/* Step badge & Action Type dropdown */}
                    <div className="md:col-span-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="h-6 w-12 bg-indigo-600 text-white rounded font-mono text-[11px] font-bold flex items-center justify-center shadow-sm">
                          Step {step.stepNumber}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Action Type</label>
                        <select
                          value={step.actionType}
                          onChange={(e) => handleUpdateStepField(idx, 'actionType', e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none focus:border-indigo-500 font-semibold text-slate-700 shadow-sm"
                        >
                          <option value="navigate">Navigate</option>
                          <option value="click">Click</option>
                          <option value="type">Type</option>
                          <option value="verify">Verify</option>
                        </select>
                      </div>
                    </div>

                    {/* Step Fields Details */}
                    <div className="md:col-span-9 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Target Element Hint</label>
                          <input
                            type="text"
                            value={step.targetHint}
                            onChange={(e) => handleUpdateStepField(idx, 'targetHint', e.target.value)}
                            placeholder="e.g. Login button or input field..."
                            className="w-full text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2.5 outline-none focus:border-indigo-500 text-slate-700 shadow-sm"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Expected Outcome</label>
                          <input
                            type="text"
                            value={step.expectedOutcome}
                            onChange={(e) => handleUpdateStepField(idx, 'expectedOutcome', e.target.value)}
                            placeholder="What should happen if successful..."
                            className="w-full text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2.5 outline-none focus:border-indigo-500 text-slate-700 shadow-sm"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Step Description / Instructions</label>
                        <textarea
                          rows={2}
                          value={step.description}
                          onChange={(e) => handleUpdateStepField(idx, 'description', e.target.value)}
                          placeholder="Provide a plain description of the step action..."
                          className="w-full text-xs bg-white border border-slate-200 rounded-lg py-2 px-2.5 outline-none focus:border-indigo-500 text-slate-700 leading-relaxed shadow-sm resize-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {startRunError && (
              <div className="p-4 bg-red-50 border border-red-100 rounded-xl text-xs text-red-800 font-medium flex items-center gap-2 mb-2">
                <AlertCircle size={16} className="text-red-500 shrink-0" />
                <div>
                  <p className="font-bold text-red-900">Automation Trigger Failure</p>
                  <p className="text-red-700 mt-0.5">{startRunError}</p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-4 border-t border-slate-100">
              <button
                onClick={handleAddStep}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-bold border border-slate-200 hover:bg-slate-50 text-slate-700 px-4 py-2.5 rounded-xl transition"
                id="add-custom-step-btn"
              >
                <Plus size={14} /> Add Custom Step
              </button>

              <button
                onClick={handleStartRun}
                disabled={isStartingRun || editedChecklist.length === 0}
                className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold px-5 py-2.5 rounded-xl shadow-sm transition disabled:bg-indigo-300 disabled:cursor-not-allowed"
                id="start-run-btn"
              >
                {isStartingRun ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Play size={12} />
                )}
                Looks good, start the run
              </button>
            </div>
          </div>
        )}

        {/* Read-Only Checklist (running, completed, failed) */}
        {!generatingChecklist && run.status !== 'draft' && run.status !== 'checklist_ready' && (
          <div className="p-6 space-y-4" id="checklist-readonly-view">
            {run.status === 'running' && (
              <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl text-xs text-blue-800 font-medium flex items-center gap-2 animate-pulse">
                <div className="w-2 h-2 rounded-full bg-blue-600 animate-ping shrink-0" />
                QA Agent is actively running automated tests against the target URL. Live logs and screenshots will update below.
              </div>
            )}

            <div className="space-y-3">
              {editedChecklist.map((step, idx) => (
                <div key={idx} className="flex items-start gap-3.5 p-4 border border-slate-150 rounded-xl bg-slate-50/50">
                  <span className="h-6 w-12 bg-slate-200 text-slate-700 rounded font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                    Step {step.stepNumber}
                  </span>
                  <div className="flex-1 text-xs">
                    <p className="font-bold text-slate-700 flex items-center gap-1.5">
                      <span className="uppercase text-[9px] px-1.5 py-0.5 bg-slate-150 rounded font-mono text-slate-500">
                        {step.actionType}
                      </span>
                      {step.targetHint && <span className="text-slate-400 font-mono text-[11px] font-normal">({step.targetHint})</span>}
                    </p>
                    <p className="text-slate-600 mt-1">{step.description}</p>
                    <p className="text-slate-400 mt-0.5"><span className="font-semibold">Expects:</span> {step.expectedOutcome}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Live Execution Logs & Screenshots */}
      {run.status !== 'draft' && run.status !== 'checklist_ready' && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-6" id="execution-logs-segment">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <Terminal className="text-indigo-600" size={18} />
              <h3 className="font-bold text-sm text-slate-800">Live Execution Timeline</h3>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-slate-500">
              {run.steps?.length || 0} Steps Executed
            </span>
          </div>

          <div className="p-6">
            {/* Live Progress Bar */}
            {(() => {
              const completedCount = run.steps?.length || 0;
              const totalCount = editedChecklist.length || 1;
              const progressPercentage = Math.min(Math.round((completedCount / totalCount) * 100), 100);
              
              return (
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Activity className="text-indigo-600 animate-pulse" size={14} />
                      <span className="text-xs font-bold text-slate-700">Execution Progress</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-indigo-600">
                      {completedCount} / {totalCount} Steps ({progressPercentage}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${progressPercentage}%` }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                      className="bg-indigo-600 h-full rounded-full"
                    />
                  </div>
                </div>
              );
            })()}

            {(!run.steps || run.steps.length === 0) ? (
              <div className="text-center py-12" id="no-steps-loader">
                <span className="inline-block w-6 h-6 border-3 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-3" />
                <p className="text-xs text-slate-500 font-semibold">Waiting for the first execution step from background runner...</p>
              </div>
            ) : (
              <div className="relative border-l-2 border-slate-100 pl-6 ml-4 space-y-6">
                {run.steps.map((step: any, idx: number) => {
                  const isFailed = step.status === 'failed' || step.status === 'blocked' || step.status === 'failure';
                  const isSuccess = step.status === 'success';
                  
                  return (
                    <div key={step.id || idx} className="relative">
                      {/* Step Icon Node */}
                      <span className={`absolute -left-[35px] top-0.5 h-6 w-6 rounded-full border-4 border-white flex items-center justify-center shadow-sm ${
                        isSuccess 
                          ? 'bg-emerald-500 text-white' 
                          : isFailed 
                            ? 'bg-red-500 text-white' 
                            : 'bg-amber-500 text-white'
                      }`}>
                        {isSuccess ? (
                          <Check size={10} strokeWidth={3} />
                        ) : isFailed ? (
                          <AlertCircle size={10} strokeWidth={3} />
                        ) : (
                          <span className="animate-spin h-2 w-2 border-2 border-white border-t-transparent rounded-full" />
                        )}
                      </span>

                      {/* Step Details */}
                      <div className="bg-slate-50/60 border border-slate-150 rounded-xl p-4 hover:shadow-xs transition">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <span className="font-mono text-[11px] bg-slate-200/60 px-1.5 py-0.5 rounded text-slate-600">
                              Step {idx + 1}
                            </span>
                            <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full ${
                              isSuccess 
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                : isFailed 
                                  ? 'bg-red-50 text-red-700 border border-red-200' 
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              {step.status}
                            </span>
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(step.timestamp).toLocaleTimeString()}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 font-medium leading-relaxed mb-3 break-words">
                          {step.action}
                        </p>

                        {/* Screenshot Thumbnail */}
                        {step.screenshot && (
                          <div className="mt-2">
                            <div 
                              onClick={() => setEnlargedScreenshot(step.screenshot)}
                              className="inline-block relative rounded-lg overflow-hidden border border-slate-200 cursor-zoom-in group bg-slate-950 shadow-xs"
                            >
                              <img 
                                src={step.screenshot} 
                                alt={`Screenshot Step ${idx + 1}`}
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
            )}
          </div>
        </div>
      )}
    </>
  )}

      {/* QA Evaluation Report View */}
      {run.report && activeTab === 'report' && (
        <div className="space-y-6 mb-6" id="qa-evaluation-report-view">
          {/* Verdict & Metrics Dashboard Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
              {/* Overall Verdict */}
              <div className="md:col-span-1 border-r border-slate-100 pr-6">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Overall Verdict</label>
                {(() => {
                  const verdict = run.report.overallVerdict;
                  const isPass = verdict === 'pass';
                  const isFail = verdict === 'fail';
                  
                  return (
                    <div className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-xl border text-sm font-bold shadow-xs uppercase tracking-wider ${
                      isPass 
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                        : isFail 
                          ? 'bg-red-50 text-red-700 border-red-200' 
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {isPass ? (
                        <CheckCircle2 size={18} className="text-emerald-600" />
                      ) : isFail ? (
                        <AlertCircle size={18} className="text-red-600" />
                      ) : (
                        <AlertTriangle size={18} className="text-amber-600" />
                      )}
                      <span>{verdict}</span>
                    </div>
                  );
                })()}
                <p className="text-[11px] text-slate-400 mt-3 leading-relaxed">
                  Synthesized by Claude 3.5 Sonnet based on original instructions and execution details.
                </p>
              </div>

              {/* Confidence Score */}
              <div className="md:col-span-1 border-r border-slate-100 px-0 md:px-6">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Confidence Score</label>
                <div className="flex items-center gap-4">
                  <div className="relative h-16 w-16 flex items-center justify-center shrink-0">
                    <svg className="w-full h-full transform -rotate-90">
                      <circle 
                        cx="32" 
                        cy="32" 
                        r="28" 
                        stroke="#f1f5f9" 
                        strokeWidth="6" 
                        fill="transparent" 
                      />
                      <motion.circle 
                        cx="32" 
                        cy="32" 
                        r="28" 
                        stroke="#4f46e5" 
                        strokeWidth="6" 
                        fill="transparent" 
                        strokeDasharray={175}
                        initial={{ strokeDashoffset: 175 }}
                        animate={{ strokeDashoffset: 175 - (175 * run.report.confidenceScore) / 100 }}
                        transition={{ duration: 0.8, ease: 'easeOut' }}
                      />
                    </svg>
                    <span className="absolute text-xs font-bold font-mono text-indigo-600">
                      {run.report.confidenceScore}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-normal">
                    Based on verification coverage and success rate of tested requirements.
                  </p>
                </div>
              </div>

              {/* Run Summary Indicators */}
              <div className="md:col-span-1 pl-0 md:pl-6">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Verification Coverage</label>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium text-slate-600">
                    <span>Met Requirements</span>
                    <span className="font-semibold text-slate-800">
                      {run.report.requirementResults.filter(r => r.matches).length} / {run.report.requirementResults.length}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs font-medium text-slate-600">
                    <span>Flagged Issues</span>
                    <span className={`font-semibold ${run.report.discrepancies.length > 0 ? 'text-red-600' : 'text-slate-500'}`}>
                      {run.report.discrepancies.length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Verified Requirements List */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-500" />
                Requirements Verification Checklist
              </h3>
            </div>
            <div className="p-6 divide-y divide-slate-100">
              {run.report.requirementResults.map((result, idx) => (
                <div key={idx} className="py-4 first:pt-0 last:pb-0 flex items-start gap-4">
                  <span className={`h-5 w-5 rounded-full shrink-0 flex items-center justify-center mt-0.5 ${
                    result.matches 
                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' 
                      : 'bg-red-50 text-red-600 border border-red-200'
                  }`}>
                    {result.matches ? <Check size={12} strokeWidth={3} /> : <AlertCircle size={12} />}
                  </span>
                  <div className="flex-1 text-xs">
                    <p className="font-bold text-slate-700 mb-1">{result.requirement}</p>
                    <p className="text-slate-500 font-medium">
                      <span className="text-slate-400 font-semibold">Observed: </span>
                      {result.observed}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Flagged Issues Section */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <AlertCircle size={16} className="text-red-500" />
                Flagged Discrepancies & Evidence
              </h3>
            </div>
            <div className="p-6">
              {run.report.discrepancies.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 italic">
                  No issues flagged during this QA run. Excellent coverage!
                </div>
              ) : (
                <div className="space-y-6">
                  {run.report.discrepancies.map((issue, idx) => {
                    // Try to find a matching failed step with a screenshot to show as evidence
                    const matchingFailedStep = run.steps?.find(
                      (s: any) => s.status !== 'success' && s.screenshot
                    );
                    
                    return (
                      <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 border border-red-100 bg-red-50/20 rounded-xl">
                        {/* Text Description */}
                        <div className="md:col-span-7 flex gap-3">
                          <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={16} />
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-red-900 uppercase tracking-wide">Issue #{idx + 1}</p>
                            <p className="text-xs text-slate-700 leading-relaxed font-medium">{issue}</p>
                          </div>
                        </div>

                        {/* Screenshot Evidence Side-by-Side */}
                        <div className="md:col-span-5">
                          {matchingFailedStep ? (
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide block">Evidence Screenshot</label>
                              <div 
                                onClick={() => setEnlargedScreenshot(matchingFailedStep.screenshot)}
                                className="border border-slate-200 rounded-lg overflow-hidden bg-slate-900 shadow-xs relative group cursor-zoom-in"
                              >
                                <img 
                                  src={matchingFailedStep.screenshot} 
                                  alt="Failed step screenshot evidence" 
                                  referrerPolicy="no-referrer"
                                  className="w-full h-28 object-cover group-hover:opacity-85 transition"
                                />
                                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition">
                                  <Eye size={16} />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="h-full border border-dashed border-slate-200 rounded-lg p-4 flex items-center justify-center text-[11px] text-slate-400 italic">
                              No visual evidence captured.
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enlarged Image Modal */}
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
              alt="Enlarged screenshot view" 
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[80vh] object-contain mx-auto"
            />
          </div>
        </div>
      )}

      {/* Developer API Payload Verification Panel */}
      {exactRequestFormat && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm mb-6" id="dev-verification-section">
          <div 
            onClick={() => setShowDeveloperPanel(!showDeveloperPanel)}
            className="px-5 py-4 border-b border-slate-100 flex items-center justify-between cursor-pointer bg-amber-50/30 hover:bg-amber-50/50 transition"
          >
            <div className="flex items-center gap-2 text-amber-800">
              <Code size={16} />
              <span className="font-bold text-xs uppercase tracking-wider">Developer API Call Verification</span>
            </div>
            <span className="text-[10px] font-semibold text-amber-700 hover:underline">
              {showDeveloperPanel ? 'Collapse Payload' : 'Expand Payload'}
            </span>
          </div>

          {showDeveloperPanel && (
            <div className="p-5 bg-slate-900 text-emerald-400 font-mono text-xs overflow-x-auto space-y-4" id="dev-verification-code">
              <div>
                <p className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-1">// API REST Call Endpoint</p>
                <p className="text-white font-semibold">POST {exactRequestFormat.endpoint}</p>
              </div>

              <div>
                <p className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-1">// API Headers Config</p>
                <pre className="text-amber-300">{JSON.stringify(exactRequestFormat.headers, null, 2)}</pre>
              </div>

              <div>
                <p className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-1">// Request Body Payload Sent to OpenRouter</p>
                <pre className="text-emerald-300 whitespace-pre-wrap">{JSON.stringify(exactRequestFormat.payload, null, 2)}</pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Database Raw Record Console Section */}
      <div className="bg-slate-900 border border-slate-850 rounded-2xl overflow-hidden shadow-md">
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

        {/* Code display window */}
        <div className="p-5 overflow-x-auto max-h-[400px]" id="json-code-container">
          <pre className="text-xs font-mono text-emerald-400 leading-relaxed whitespace-pre" id="json-raw-data">
            {JSON.stringify(run, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
