import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  Plus, 
  Search, 
  Cpu, 
  CheckCircle2, 
  HelpCircle, 
  AlertCircle, 
  Loader2, 
  ArrowRight,
  RefreshCw,
  Layers,
  Database
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { RequirementSource, TestCase } from '../types';

interface RequirementSourcesProps {
  onNavigateToNewRun: () => void;
}

export default function RequirementSources({ onNavigateToNewRun }: RequirementSourcesProps) {
  const [sources, setSources] = useState<RequirementSource[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loadingSources, setLoadingSources] = useState(true);
  const [loadingTestCases, setLoadingTestCases] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [showAddForm, setShowAddForm] = useState(false);
  const [sourceType, setSourceType] = useState<'FRD' | 'BRD' | 'JIRA_TICKET'>('FRD');
  const [title, setTitle] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [jiraKey, setJiraKey] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Selection & Generation states
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generatedTestCases, setGeneratedTestCases] = useState<TestCase[]>([]);
  const [showGenSuccess, setShowGenSuccess] = useState(false);

  const fetchSources = async () => {
    try {
      setLoadingSources(true);
      const res = await fetch('/api/requirement-sources');
      if (!res.ok) throw new Error('Failed to fetch requirement sources');
      const data = await res.json();
      setSources(data);
    } catch (err: any) {
      setError(err.message || 'Error loading sources');
    } finally {
      setLoadingSources(false);
    }
  };

  const fetchTestCases = async () => {
    try {
      setLoadingTestCases(true);
      const res = await fetch('/api/test-cases');
      if (!res.ok) throw new Error('Failed to fetch test cases');
      const data = await res.json();
      setTestCases(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingTestCases(false);
    }
  };

  useEffect(() => {
    fetchSources();
    fetchTestCases();
  }, []);

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title && sourceType !== 'JIRA_TICKET') return;
    if (!rawContent && sourceType !== 'JIRA_TICKET') return;
    if (sourceType === 'JIRA_TICKET' && !jiraKey) return;

    try {
      setSubmitting(true);
      setError(null);

      let res;
      if (sourceType === 'JIRA_TICKET') {
        res = await fetch('/api/requirement-sources/jira', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jiraKey })
        });
      } else {
        res = await fetch('/api/requirement-sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceType, title, rawContent })
        });
      }

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to register source');
      }

      await fetchSources();
      setShowAddForm(false);
      setTitle('');
      setRawContent('');
      setJiraKey('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedSourceIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleGenerateTestCases = async () => {
    if (selectedSourceIds.length === 0) return;
    try {
      setGenerating(true);
      setError(null);
      const res = await fetch('/api/test-cases/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceIds: selectedSourceIds })
      });

      if (!res.ok) throw new Error('Failed to generate test cases from selected sources');
      const data = await res.json();
      setGeneratedTestCases(data);
      setShowGenSuccess(true);
      await fetchTestCases();
      setSelectedSourceIds([]);
    } catch (err: any) {
      setError(err.message || 'Checklist/test case generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6" id="requirement-sources-root">
      {/* Top action block */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm" id="sources-action-header">
        <div>
          <h2 className="text-lg font-bold text-slate-800">Requirements Repository</h2>
          <p className="text-xs text-slate-500 mt-1">Upload functional specifications, product specifications, or fetch Jira tickets, then compile them into executable test suites.</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm transition"
            id="toggle-add-source-form-btn"
          >
            <Plus size={16} />
            Add Requirement Source
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2 text-xs font-medium" id="sources-error-alert">
          <AlertCircle size={16} className="text-red-500 shrink-0" />
          {error}
        </div>
      )}

      {/* Slide down container to register new source */}
      <AnimatePresence>
        {showAddForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            key="add-source-form-container"
          >
            <form onSubmit={handleCreateSource} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4" id="add-source-form">
              <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">Register Specification / Ticket</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Source Type</label>
                  <select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as any)}
                    className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:ring-1 focus:ring-indigo-500"
                    id="add-source-type-select"
                  >
                    <option value="FRD">Functional Requirements Doc (FRD)</option>
                    <option value="BRD">Business Requirements Doc (BRD)</option>
                    <option value="JIRA_TICKET">Jira Ticket Connection</option>
                  </select>
                </div>

                {sourceType !== 'JIRA_TICKET' ? (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Document Title</label>
                    <input
                      type="text"
                      placeholder="e.g. Authenticated checkout process"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-indigo-500"
                      required
                      id="add-source-title-input"
                    />
                  </div>
                ) : (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Jira Issue Key</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. HACK-12"
                        value={jiraKey}
                        onChange={(e) => setJiraKey(e.target.value)}
                        className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg uppercase tracking-wider focus:ring-1 focus:ring-indigo-500 font-mono"
                        required
                        id="add-source-jira-key-input"
                      />
                      <span className="text-slate-400 text-xs self-center shrink-0">Supports automatic demo simulation</span>
                    </div>
                  </div>
                )}
              </div>

              {sourceType === 'JIRA_TICKET' && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
                  <p className="font-bold text-slate-800 flex items-center gap-1.5">
                    <HelpCircle size={14} className="text-indigo-600 animate-pulse" />
                    How to generate a Jira API Token and connect your workspace:
                  </p>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>Log in to your Atlassian Account site: <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">Atlassian API Tokens Portal</a>.</li>
                    <li>Click <strong>Create API token</strong>, label it (e.g., "QA Automation Agent"), and copy the token.</li>
                    <li>Configure these environment variables in your server's <code>.env</code> file:
                      <ul className="list-disc pl-5 mt-1 font-mono text-[10px] text-slate-500 space-y-0.5">
                        <li><code>JIRA_DOMAIN=your-subdomain.atlassian.net</code></li>
                        <li><code>JIRA_EMAIL=your-atlassian-account-email@example.com</code></li>
                        <li><code>JIRA_API_TOKEN=your_copied_api_token</code></li>
                      </ul>
                    </li>
                  </ol>
                  <p className="text-[10px] text-indigo-600 font-semibold bg-indigo-50/50 border border-indigo-150 px-2 py-1 rounded">
                    💡 Hackathon Demo Note: If Jira variables are not declared in your environment, our server automatically runs a simulated secure fallback parsing matching your target ticket key so you can demonstrate the full Jira integration pipeline seamlessly!
                  </p>
                </div>
              )}

              {sourceType !== 'JIRA_TICKET' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Raw Specification Text Content</label>
                  <textarea
                    placeholder="Paste functional criteria, acceptance parameters, or plain instruction paragraphs..."
                    rows={5}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono focus:ring-1 focus:ring-indigo-500"
                    required
                    id="add-source-content-textarea"
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition"
                  id="cancel-add-source-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition shadow-sm disabled:opacity-50"
                  id="submit-add-source-btn"
                >
                  {submitting && <Loader2 size={12} className="animate-spin" />}
                  {sourceType === 'JIRA_TICKET' ? 'Connect & Retrieve Issue' : 'Register Source'}
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Grid: Requirement Sources List & Test Suites preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" id="sources-suites-grid">
        {/* Left 2 cols: Sources Repository */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center bg-white p-4 rounded-xl border border-slate-200" id="sources-list-header">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Layers size={16} className="text-indigo-600" />
              Registered Specifications ({sources.length})
            </h3>
            {selectedSourceIds.length > 0 && (
              <motion.button
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                onClick={handleGenerateTestCases}
                disabled={generating}
                className="flex items-center gap-2 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                id="generate-test-cases-btn"
              >
                {generating ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Cpu size={12} />
                )}
                Compile Selected ({selectedSourceIds.length}) →
              </motion.button>
            )}
          </div>

          {loadingSources ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center" id="sources-loading-container">
              <span className="inline-block w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4" />
              <p className="text-xs font-semibold text-slate-500">Loading requirement repository...</p>
            </div>
          ) : sources.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center" id="sources-empty-container">
              <FileText size={40} className="text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-bold text-slate-700">No specifications registered yet</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">Upload Functional Requirement Docs, Business Requirement Docs, or query JIRA Tickets to generate your testing matrix.</p>
              <button
                onClick={() => setShowAddForm(true)}
                className="mt-4 px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition"
                id="empty-add-source-btn"
              >
                + Register First Source
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4" id="sources-cards-grid">
              {sources.map((src) => {
                const isSelected = selectedSourceIds.includes(src._id);
                return (
                  <div
                    key={src._id}
                    onClick={() => handleToggleSelect(src._id)}
                    className={`cursor-pointer group relative p-5 bg-white rounded-xl border transition-all ${
                      isSelected 
                        ? 'border-indigo-600 ring-1 ring-indigo-600 bg-indigo-50/20' 
                        : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
                    }`}
                    id={`source-card-${src._id}`}
                  >
                    <div className="absolute top-4 right-4 h-4 w-4 rounded border border-slate-300 flex items-center justify-center bg-white group-hover:border-indigo-500 transition">
                      {isSelected && <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />}
                    </div>

                    <div className="flex gap-3 items-start">
                      <div className={`p-2 rounded-lg shrink-0 ${
                        src.sourceType === 'JIRA_TICKET' ? 'bg-blue-50 text-blue-600' :
                        src.sourceType === 'FRD' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'
                      }`}>
                        <FileText size={18} />
                      </div>
                      <div className="pr-6">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-wider mb-2 uppercase border" style={{
                          backgroundColor: src.sourceType === 'JIRA_TICKET' ? '#EFF6FF' : src.sourceType === 'FRD' ? '#EEF2FF' : '#ECFDF5',
                          color: src.sourceType === 'JIRA_TICKET' ? '#1D4ED8' : src.sourceType === 'FRD' ? '#4F46E5' : '#047857',
                          borderColor: src.sourceType === 'JIRA_TICKET' ? '#DBEAFE' : src.sourceType === 'FRD' ? '#E0E7FF' : '#D1FAE5',
                        }}>
                          {src.sourceType} {src.jiraKey ? `(${src.jiraKey})` : ''}
                        </span>
                        <h4 className="font-bold text-xs text-slate-800 line-clamp-1">{src.title}</h4>
                        <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-3 font-mono leading-relaxed">{src.rawContent}</p>
                        <p className="text-[9px] text-slate-400 mt-3">Registered: {new Date(src.createdAt).toLocaleDateString()}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 1 col: Generated Executable Test Cases */}
        <div className="space-y-4" id="executable-testcases-panel">
          <div className="bg-white p-4 rounded-xl border border-slate-200" id="testcases-header">
            <h3 className="text-sm font-bold text-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600" />
                Compiled Test Cases
              </span>
              <span className="text-xs px-2.5 py-0.5 bg-slate-100 rounded-full font-bold text-slate-500">
                {testCases.length}
              </span>
            </h3>
          </div>

          {loadingTestCases ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center" id="testcases-loading">
              <Loader2 size={24} className="animate-spin text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-500">Loading test catalog...</p>
            </div>
          ) : testCases.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center" id="testcases-empty">
              <p className="text-xs font-bold text-slate-500">No test cases generated yet</p>
              <p className="text-[11px] text-slate-400 mt-1">Select one or more specifications and click "Compile" to let Gemini build structured QA suites.</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1" id="testcases-list">
              {testCases.map((tc) => (
                <div key={tc._id} className="p-4 bg-white rounded-xl border border-slate-200 hover:shadow-sm transition" id={`tc-card-${tc._id}`}>
                  <div className="flex justify-between items-start gap-2">
                    <h5 className="font-bold text-xs text-slate-800">{tc.title}</h5>
                    <span className={`text-[9px] px-2 py-0.5 rounded font-bold border shrink-0 capitalize ${
                      tc.status === 'passed' ? 'bg-green-50 text-green-700 border-green-200' :
                      tc.status === 'failed' ? 'bg-red-50 text-red-700 border-red-200' :
                      tc.status === 'blocked' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                      'bg-slate-50 text-slate-600 border-slate-200'
                    }`}>
                      {tc.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-3 pl-3 border-l-2 border-indigo-100 space-y-1.5" id={`tc-steps-${tc._id}`}>
                    {tc.steps.map((st) => (
                      <p key={st.stepNumber} className="text-[10px] text-slate-500 leading-normal">
                        <span className="font-bold text-indigo-600 mr-1">{st.stepNumber}.</span> {st.description}
                      </p>
                    ))}
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-50 flex justify-between items-center">
                    <span className="text-[9px] text-slate-400">Steps: {tc.steps.length}</span>
                    <button
                      onClick={onNavigateToNewRun}
                      className="flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                      id={`run-tc-btn-${tc._id}`}
                    >
                      Run Test Case <ArrowRight size={10} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Generation success modal/drawer */}
      <AnimatePresence>
        {showGenSuccess && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50"
            id="success-generation-modal"
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2 text-green-600">
                  <CheckCircle2 size={20} />
                  <h3 className="font-bold text-base text-slate-800">Test Cases Successfully Compiled</h3>
                </div>
                <button
                  onClick={() => setShowGenSuccess(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold"
                  id="close-success-modal-btn"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 flex-1">
                <p className="text-xs text-slate-500">Gemini successfully compiled your requirement sources into the following structured test cases. These are now loaded and ready for immediate automated execution sessions.</p>
                
                {generatedTestCases.map((tc, idx) => (
                  <div key={idx} className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <h4 className="font-bold text-xs text-indigo-900 mb-2">{tc.title}</h4>
                    <div className="space-y-2">
                      {tc.steps.map((st) => (
                        <div key={st.stepNumber} className="flex gap-2 items-start text-[11px] text-slate-600">
                          <span className="font-bold text-indigo-600">{st.stepNumber}.</span>
                          <div>
                            <p className="font-semibold">{st.description}</p>
                            <p className="text-[10px] text-slate-400">Action: <span className="font-mono">{st.actionType}</span> | Hint: <span className="italic">"{st.targetHint}"</span></p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3 shrink-0">
                <button
                  onClick={() => setShowGenSuccess(false)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition"
                  id="success-dismiss-btn"
                >
                  Back to Repo
                </button>
                <button
                  onClick={() => { setShowGenSuccess(false); onNavigateToNewRun(); }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition shadow-sm"
                  id="success-go-to-new-run-btn"
                >
                  Configure Run Session →
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
