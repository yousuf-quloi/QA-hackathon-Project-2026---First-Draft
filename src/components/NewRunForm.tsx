import { useState, useEffect, FormEvent } from 'react';
import { 
  Play, 
  Globe, 
  Lock, 
  User, 
  Eye, 
  EyeOff, 
  Sparkles, 
  CheckSquare,
  Square,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Layers,
  ArrowLeft,
  FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TestCase, RequirementSource } from '../types';

interface NewRunFormProps {
  onSuccess: (createdRun: any) => void;
  onCancel: () => void;
  onNavigateToSources?: () => void;
}

export default function NewRunForm({ onSuccess, onCancel, onNavigateToSources }: NewRunFormProps) {
  const [step, setStep] = useState<'setup' | 'review'>('setup');
  
  // Target settings
  const [targetUrl, setTargetUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // Requirement sources states
  const [sources, setSources] = useState<RequirementSource[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [loadingSources, setLoadingSources] = useState(true);
  
  // Generated test cases states
  const [generatedTestCases, setGeneratedTestCases] = useState<TestCase[]>([]);
  const [selectedTestCaseIds, setSelectedTestCaseIds] = useState<string[]>([]);
  const [expandedTestCaseIds, setExpandedTestCaseIds] = useState<string[]>([]);
  
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load available requirement sources
  useEffect(() => {
    const fetchSources = async () => {
      try {
        setLoadingSources(true);
        const res = await fetch('/api/requirement-sources');
        if (!res.ok) throw new Error('Failed to retrieve requirement sources');
        const data = await res.json();
        setSources(data);
        // Pre-select all available requirement sources by default
        if (data.length > 0) {
          setSelectedSourceIds(data.map((s: any) => s._id));
        }
      } catch (err: any) {
        setError(err.message || 'Error loading requirement sources repository.');
      } finally {
        setLoadingSources(false);
      }
    };

    fetchSources();
  }, []);

  const handleToggleSource = (id: string) => {
    setSelectedSourceIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllSources = () => {
    if (selectedSourceIds.length === sources.length) {
      setSelectedSourceIds([]);
    } else {
      setSelectedSourceIds(sources.map(s => s._id));
    }
  };

  const handleGenerateTestCases = async () => {
    setError(null);

    if (!targetUrl.trim()) {
      setError('Please provide a valid target URL.');
      return;
    }

    // Simple URL validation
    try {
      const urlToTest = targetUrl.startsWith('http://') || targetUrl.startsWith('https://') 
        ? targetUrl 
        : `https://${targetUrl}`;
      new URL(urlToTest);
    } catch {
      setError('The provided Target URL is invalid. Please double check.');
      return;
    }

    if (selectedSourceIds.length === 0) {
      setError('Please select at least one requirement source to generate test cases.');
      return;
    }

    try {
      setGenerating(true);

      const response = await fetch('/api/runs/generate-test-cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requirementSourceIds: selectedSourceIds }),
        credentials: 'include',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || errorData.details || 'Failed to generate test cases.');
      }

      const testCasesData = await response.json();
      setGeneratedTestCases(testCasesData);
      // Auto-select all generated test cases by default
      setSelectedTestCaseIds(testCasesData.map((tc: any) => tc._id));
      // Auto-expand the first test case for friendly review
      if (testCasesData.length > 0) {
        setExpandedTestCaseIds([testCasesData[0]._id]);
      }
      setStep('review');
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'An error occurred during test cases generation.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleTestCase = (id: string) => {
    setSelectedTestCaseIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleToggleExpandTestCase = (id: string) => {
    setExpandedTestCaseIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllTestCases = () => {
    if (selectedTestCaseIds.length === generatedTestCases.length) {
      setSelectedTestCaseIds([]);
    } else {
      setSelectedTestCaseIds(generatedTestCases.map(tc => tc._id));
    }
  };

  const handleSubmitRun = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedTestCaseIds.length === 0) {
      setError('Please select at least one Test Case to execute.');
      return;
    }

    try {
      setSubmitting(true);

      const payload = {
        targetUrl: targetUrl.trim(),
        testCaseIds: selectedTestCaseIds,
        username: username.trim(),
        password: password.trim()
      };

      const response = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || errorData.details || 'Failed to trigger run session.');
      }

      const savedRun = await response.json();
      onSuccess(savedRun);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'An error occurred while launching execution run.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingSources) {
    return (
      <div className="py-16 text-center" id="new-run-loading">
        <Loader2 size={32} className="animate-spin text-indigo-600 mx-auto mb-4" />
        <p className="text-sm font-semibold text-slate-500">Loading requirement repository...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4" id="new-run-form-container">
      {/* Step Indicator */}
      <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4" id="new-run-wizard-header">
        <div>
          <h2 className="text-lg font-bold text-slate-800">
            {step === 'setup' ? 'Configure Run & Select Specs' : 'Review Generated Test Cases'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {step === 'setup' 
              ? 'Specify target website details and select the requirement sources to analyze.' 
              : 'Approve or customize the test cases generated by Claude-3.5-Sonnet before running.'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
          <span className={`px-2.5 py-1 rounded-full ${step === 'setup' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>1. Setup</span>
          <ArrowRight size={14} className="text-slate-300" />
          <span className={`px-2.5 py-1 rounded-full ${step === 'review' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>2. Review</span>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2 text-xs font-medium" id="new-run-error">
          <AlertCircle size={16} className="text-red-500 shrink-0" />
          {error}
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 'setup' ? (
          <motion.div
            key="setup-view"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.15 }}
            className="space-y-6"
            id="setup-step-view"
          >
            {/* Host & Credentials */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6" id="setup-form-grid">
              {/* Target Host */}
              <div className="md:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4" id="target-url-card">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <Globe size={16} className="text-indigo-600" />
                  Target Host URL
                </h3>
                
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Target Application Endpoint</label>
                  <div className="relative">
                    <Globe className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="https://example.com/checkout"
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      className="w-full text-xs pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-1 focus:ring-indigo-500 font-mono"
                      required
                      id="target-url-input"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1.5">Specify any public HTTP/HTTPS URL. The AI runner will boot a real browser to interact with this site.</p>
                </div>

                {/* Popular examples presets */}
                <div className="pt-1">
                  <span className="text-[10px] font-bold text-slate-400 block mb-1.5">Preset Demos:</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetUrl('https://the-internet.herokuapp.com/login')}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-medium rounded-md transition"
                      id="preset-internet-login-btn"
                    >
                      The Internet Login Demo
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetUrl('https://bonigarcia.github.io/selenium-webdriver-java/web-form.html')}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-medium rounded-md transition"
                      id="preset-selenium-form-btn"
                    >
                      Selenium Practice Web Form
                    </button>
                  </div>
                </div>
              </div>

              {/* Secure Credentials */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4" id="credentials-card">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <Lock size={16} className="text-indigo-600" />
                  Secure Auth Credentials
                </h3>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Username / Email (Optional)</label>
                    <div className="relative">
                      <User className="absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="e.g. tom_smith"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-indigo-500"
                        id="username-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Password (Optional)</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="e.g. SuperSecretPassword"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full text-xs pl-8 pr-10 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-indigo-500"
                        id="password-input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                        id="toggle-password-visibility-btn"
                      >
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                  <p className="text-[9px] text-slate-400 leading-normal">🔒 Raw passwords are encrypted immediately in our secure vault using AES-256.</p>
                </div>
              </div>
            </div>

            {/* Select Requirement Sources */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4" id="select-sources-card">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3" id="select-sources-header">
                <div>
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Layers size={16} className="text-indigo-600" />
                    Select Requirement Sources to Analyze
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">Select one or more specifications. Claude-3.5-Sonnet will automatically translate these documents into clean test cases.</p>
                </div>
                {sources.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAllSources}
                    className="px-3 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-600 transition"
                    id="select-all-sources-btn"
                  >
                    {selectedSourceIds.length === sources.length ? 'Clear All' : 'Select All'}
                  </button>
                )}
              </div>

              {sources.length === 0 ? (
                <div className="py-8 text-center" id="sources-empty-state">
                  <FileText size={32} className="text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-500">No specifications found in the repository.</p>
                  <p className="text-[10px] text-slate-400 mt-1 max-w-sm mx-auto">Please add a functional requirement document, business requirement spec, or connect Jira tickets first.</p>
                  {onNavigateToSources && (
                    <button
                      type="button"
                      onClick={onNavigateToSources}
                      className="mt-4 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[10px] font-bold transition"
                    >
                      Go to Requirements Repository →
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[300px] overflow-y-auto pr-1" id="sources-selection-grid">
                  {sources.map((src) => {
                    const isChecked = selectedSourceIds.includes(src._id);
                    return (
                      <div
                        key={src._id}
                        onClick={() => handleToggleSource(src._id)}
                        className={`cursor-pointer group flex gap-3 p-4 bg-white rounded-xl border transition ${
                          isChecked 
                            ? 'border-indigo-600 bg-indigo-50/10' 
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                        id={`select-src-card-${src._id}`}
                      >
                        <div className="text-indigo-600 self-start mt-0.5">
                          {isChecked ? <CheckSquare size={16} /> : <Square size={16} className="text-slate-300 group-hover:text-slate-400" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider ${
                              src.sourceType === 'JIRA_TICKET' ? 'bg-blue-50 text-blue-700 border border-blue-100' :
                              src.sourceType === 'FRD' ? 'bg-purple-50 text-purple-700 border border-purple-100' :
                              'bg-amber-50 text-amber-700 border border-amber-100'
                            }`}>
                              {src.sourceType === 'JIRA_TICKET' ? 'Jira Ticket' : src.sourceType}
                            </span>
                            {src.jiraKey && (
                              <span className="font-mono text-[9px] text-slate-500 font-bold">{src.jiraKey}</span>
                            )}
                          </div>
                          <h4 className="font-bold text-xs text-slate-800 truncate">{src.title}</h4>
                          <p className="text-[10px] text-slate-400 line-clamp-2 mt-1 whitespace-pre-line leading-relaxed">
                            {src.rawContent}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 1 Actions */}
            <div className="flex justify-end gap-3 pt-2" id="setup-step-actions">
              <button
                type="button"
                onClick={onCancel}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
                id="setup-cancel-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerateTestCases}
                disabled={generating || selectedSourceIds.length === 0 || !targetUrl.trim()}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-sm disabled:opacity-50"
                id="setup-generate-btn"
              >
                {generating ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Claude is Translating Requirements...
                  </>
                ) : (
                  <>
                    <Sparkles size={14} className="animate-pulse" />
                    Generate Test Cases with Claude-3.5-Sonnet
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.form
            key="review-view"
            onSubmit={handleSubmitRun}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.15 }}
            className="space-y-6"
            id="review-step-view"
          >
            {/* Confirmation Banner */}
            <div className="p-4 bg-indigo-50/65 border border-indigo-100 rounded-2xl flex items-start gap-3" id="confirmation-banner">
              <div className="p-2 bg-indigo-100 text-indigo-700 rounded-lg">
                <Sparkles size={16} />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-800">Generated Test Suite Ready for Confirmation</h3>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Claude-3.5-Sonnet successfully parsed your specification resources and generated <strong>{generatedTestCases.length} distinct test cases</strong>.
                  Please review each suite, toggle checkboxes to select which ones to run, and click the eye icon to expand steps checklist before deployment.
                </p>
              </div>
            </div>

            {/* Test Cases List */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4" id="review-test-cases-card">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3" id="review-tc-header">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Step-by-Step Confirmation Catalog
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">Select which generated suites you want to include in this live run session.</p>
                </div>
                <button
                  type="button"
                  onClick={handleSelectAllTestCases}
                  className="px-3 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-600 transition"
                  id="review-select-all-btn"
                >
                  {selectedTestCaseIds.length === generatedTestCases.length ? 'Clear All' : 'Select All'}
                </button>
              </div>

              <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1" id="review-tc-list">
                {generatedTestCases.map((tc) => {
                  const isChecked = selectedTestCaseIds.includes(tc._id);
                  const isExpanded = expandedTestCaseIds.includes(tc._id);

                  return (
                    <div 
                      key={tc._id}
                      className={`border rounded-xl transition ${
                        isChecked 
                          ? 'border-indigo-100 bg-slate-50/50' 
                          : 'border-slate-200 opacity-60 bg-white'
                      }`}
                      id={`review-tc-item-${tc._id}`}
                    >
                      {/* Card Header Row */}
                      <div className="flex items-center justify-between p-4 gap-3">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          {/* Checkbox trigger */}
                          <button
                            type="button"
                            onClick={() => handleToggleTestCase(tc._id)}
                            className="text-indigo-600 focus:outline-none"
                            id={`checkbox-tc-${tc._id}`}
                          >
                            {isChecked ? <CheckSquare size={18} /> : <Square size={18} className="text-slate-300" />}
                          </button>
                          
                          {/* Title / Description */}
                          <div className="min-w-0 flex-1">
                            <h4 className="font-bold text-xs text-slate-800 truncate">{tc.title}</h4>
                            <p className="text-[10px] text-slate-400 mt-0.5">Checks count: {tc.steps.length} behavior steps</p>
                          </div>
                        </div>

                        {/* Expand toggle */}
                        <button
                          type="button"
                          onClick={() => handleToggleExpandTestCase(tc._id)}
                          className="flex items-center gap-1 px-2.5 py-1.5 hover:bg-slate-100 rounded-lg text-[10px] font-bold text-slate-600 border border-slate-200 transition"
                          id={`expand-tc-btn-${tc._id}`}
                        >
                          {isExpanded ? (
                            <>
                              <span>Hide Details</span>
                              <ChevronUp size={14} />
                            </>
                          ) : (
                            <>
                              <span>Review Steps</span>
                              <ChevronDown size={14} />
                            </>
                          )}
                        </button>
                      </div>

                      {/* Expanded Steps View */}
                      <AnimatePresence>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="overflow-hidden border-t border-slate-100 bg-white rounded-b-xl"
                          >
                            <div className="p-4 space-y-3">
                              <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Play-by-Play Test Steps Checklist:</h5>
                              <div className="overflow-x-auto">
                                <table className="w-full text-[11px] text-left border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-100 text-slate-400 font-bold text-[9px] uppercase tracking-wider">
                                      <th className="py-2 pl-1 w-10">Step</th>
                                      <th className="py-2">Description</th>
                                      <th className="py-2 w-20">Action</th>
                                      <th className="py-2">Target Hint</th>
                                      <th className="py-2">Expected Outcome</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-50 text-slate-600">
                                    {tc.steps.map((step) => (
                                      <tr key={step.stepNumber} className="hover:bg-slate-50/50">
                                        <td className="py-2 pl-1 font-bold text-indigo-500">{step.stepNumber}</td>
                                        <td className="py-2 pr-3 font-medium text-slate-700">{step.description}</td>
                                        <td className="py-2 pr-2">
                                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider ${
                                            step.actionType === 'navigate' ? 'bg-blue-50 text-blue-700' :
                                            step.actionType === 'click' ? 'bg-amber-50 text-amber-700' :
                                            step.actionType === 'type' ? 'bg-purple-50 text-purple-700' :
                                            'bg-emerald-50 text-emerald-700'
                                          }`}>
                                            {step.actionType}
                                          </span>
                                        </td>
                                        <td className="py-2 pr-2 font-mono text-[10px] text-slate-500">{step.targetHint}</td>
                                        <td className="py-2 text-slate-500">{step.expectedOutcome}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 2 Actions */}
            <div className="flex justify-between items-center pt-2" id="review-step-actions">
              <button
                type="button"
                onClick={() => setStep('setup')}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
                id="review-back-btn"
              >
                <ArrowLeft size={14} />
                Modify Configuration
              </button>
              
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
                  id="review-cancel-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || selectedTestCaseIds.length === 0}
                  className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-sm disabled:opacity-50"
                  id="review-submit-btn"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Deploying AI Browser Agent...
                    </>
                  ) : (
                    <>
                      <Play size={14} />
                      Deploy AI Runner ({selectedTestCaseIds.length})
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
