import { useState, useRef, DragEvent, ChangeEvent, FormEvent } from 'react';
import { 
  Play, 
  Globe, 
  FileText, 
  UploadCloud, 
  Lock, 
  User, 
  Eye, 
  EyeOff, 
  Sparkles, 
  X, 
  CheckCircle,
  HelpCircle
} from 'lucide-react';
import { motion } from 'motion/react';

interface NewRunFormProps {
  onSuccess: (createdRun: any) => void;
  onCancel: () => void;
}

const INSTRUCTION_TEMPLATES = [
  {
    label: 'User Authentication Check',
    text: '1. Navigate to the landing page.\n2. Click the login button in the navigation header.\n3. Verify the Username and Password inputs are visible.\n4. Input user credentials.\n5. Press Submit and check that the user dashboard loads successfully with no error banners.'
  },
  {
    label: 'Cart Checkout Flow',
    text: '1. Open the homepage.\n2. Locate the search input and search for the item "Backpack".\n3. Click on the first product card.\n4. Click the "Add to Cart" button.\n5. Open the shopping cart drawer and verify the price matches.\n6. Click "Proceed to Checkout" and ensure shipping fields are editable.'
  },
  {
    label: 'Interactive Form Validation',
    text: '1. Visit the Contact Us page.\n2. Try submitting the form empty and verify that red validation errors appear.\n3. Enter an invalid email "test@invalid" and verify the email validation error appears.\n4. Enter correct information and click Submit.\n5. Verify that a success message is displayed.'
  }
];

export default function NewRunForm({ onSuccess, onCancel }: NewRunFormProps) {
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [instructionsText, setInstructionsText] = useState('');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  
  const [showPassword, setShowPassword] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag and drop handlers
  const handleDrag = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      validateAndSetFile(file);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const validateAndSetFile = (file: File) => {
    const isPDF = file.type === 'application/pdf' || file.name.endsWith('.pdf');
    const isTXT = file.type === 'text/plain' || file.name.endsWith('.txt');
    
    if (!isPDF && !isTXT) {
      setError('Unsupported file format. Please upload a PDF or plain text (.txt) file.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) { // 10MB Limit
      setError('File is too large. Maximum supported size is 10MB.');
      return;
    }

    setError(null);
    setDocumentFile(file);
  };

  const removeFile = () => {
    setDocumentFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleTemplateClick = (templateText: string) => {
    setInstructionsText(templateText);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please provide a descriptive run title.');
      return;
    }

    if (!targetUrl.trim()) {
      setError('Please provide a valid target URL.');
      return;
    }

    // Simple URL validation regex
    try {
      const urlToTest = targetUrl.startsWith('http://') || targetUrl.startsWith('https://') 
        ? targetUrl 
        : `https://${targetUrl}`;
      new URL(urlToTest);
    } catch {
      setError('The provided Target URL is invalid. Please double check.');
      return;
    }

    if (!instructionsText.trim()) {
      setError('Please provide plain-English testing instructions.');
      return;
    }

    try {
      setLoading(true);

      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('targetUrl', targetUrl.trim());
      formData.append('instructionsText', instructionsText.trim());
      formData.append('username', username.trim());
      formData.append('password', password.trim());
      if (documentFile) {
        formData.append('documentFile', documentFile);
      }

      const response = await fetch('/api/runs', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      if (!response.ok) {
        let errMsg = 'Failed to initialize the run.';
        try {
          const contentType = response.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errorData = await response.json();
            errMsg = errorData.error || errorData.details || errMsg;
          } else {
            const txt = await response.text();
            if (txt && !txt.trim().startsWith('<')) {
              errMsg = txt;
            }
          }
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      let savedRun;
      const rawText = await response.text();
      try {
        savedRun = JSON.parse(rawText);
      } catch (parseErr: any) {
        const contentType = response.headers.get('content-type') || 'unknown';
        console.error('Failed to parse server response as JSON. Raw body:', rawText);
        throw new Error(
          `Server initialized the run successfully (Status ${response.status}) but returned a non-JSON response of type "${contentType}".\n` +
          `Raw response preview: ${rawText.substring(0, 300)}`
        );
      }
      onSuccess(savedRun);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'An error occurred while creating the QA run.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4" id="new-run-form-container">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-slate-800" id="form-heading">Launch New QA Run</h2>
          <p className="text-xs text-slate-400 mt-1">Specify test criteria and instructions for the automated review.</p>
        </div>
        <button
          onClick={onCancel}
          className="text-xs font-semibold px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl transition"
          id="cancel-run-btn"
        >
          Back to Dashboard
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 bg-white p-6 sm:p-8 border border-slate-200 rounded-2xl shadow-sm" id="new-run-form">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium" id="form-error-banner">
            {error}
          </div>
        )}

        {/* Basic Run Information */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block" htmlFor="title">
              Run Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              id="title"
              placeholder="e.g. Homepage Regression Check"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-250 focus:border-indigo-500 focus:bg-white rounded-xl text-sm transition outline-none"
              required
            />
            <span className="text-[10px] text-slate-400">Provide a clear title to identify this run on your dashboard.</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block" htmlFor="targetUrl">
              Target Web App URL <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <Globe size={16} />
              </span>
              <input
                type="text"
                id="targetUrl"
                placeholder="e.g. testapp.example.com"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                disabled={loading}
                className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-250 focus:border-indigo-500 focus:bg-white rounded-xl text-sm font-mono transition outline-none"
                required
              />
            </div>
            <span className="text-[10px] text-slate-400">The live staging/testing web URL to be audited by the QA Agent.</span>
          </div>
        </div>

        {/* Written Requirements / Plain English Instructions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700 block" htmlFor="instructionsText">
              Plain-English Testing Instructions <span className="text-red-500">*</span>
            </label>
            <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
              <Sparkles size={11} className="text-amber-500" /> Use list or step format
            </span>
          </div>

          {/* Quick template selector */}
          <div className="flex flex-wrap gap-2 pb-1" id="template-quick-select">
            <span className="text-[10px] font-bold text-slate-400 self-center">Autofill Template:</span>
            {INSTRUCTION_TEMPLATES.map((tmpl) => (
              <button
                type="button"
                key={tmpl.label}
                onClick={() => handleTemplateClick(tmpl.text)}
                className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 transition shrink-0"
              >
                {tmpl.label}
              </button>
            ))}
          </div>

          <textarea
            id="instructionsText"
            rows={6}
            placeholder="Describe step-by-step how the agent should test your application. E.g.&#10;1. Navigate to /pricing&#10;2. Verify premium card displays $19/mo&#10;3. Click pricing buttons and check signup modal."
            value={instructionsText}
            onChange={(e) => setInstructionsText(e.target.value)}
            disabled={loading}
            className="w-full px-4 py-3 bg-slate-50 border border-slate-250 focus:border-indigo-500 focus:bg-white rounded-xl text-sm font-sans transition outline-none leading-relaxed"
            required
          />
        </div>

        {/* Drag and Drop Supporting Document Upload */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">
            Supporting Document <span className="text-slate-400 font-medium">(Optional)</span>
          </label>
          
          {!documentFile ? (
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition ${
                dragActive 
                  ? 'border-indigo-500 bg-indigo-50/50' 
                  : 'border-slate-250 bg-slate-50 hover:bg-slate-100/50'
              }`}
              id="file-dropzone"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".pdf,.txt"
                className="hidden"
                id="file-input-raw"
              />
              <UploadCloud className="mx-auto text-slate-400 mb-2.5" size={32} />
              <p className="text-xs font-semibold text-slate-700">Drag & drop files or click to upload</p>
              <p className="text-[10px] text-slate-400 mt-1">Accepts PDF or Text (.txt) files up to 10MB</p>
            </div>
          ) : (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between" id="selected-file-display">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <FileText size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700 truncate">{documentFile.name}</p>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {(documentFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={removeFile}
                className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition"
                title="Remove file"
                id="remove-file-btn"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Target Credentials Section (Optional) */}
        <div className="border border-slate-150 p-5 rounded-2xl bg-slate-50/50">
          <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-3" id="credentials-heading">
            <Lock size={14} className="text-slate-400" />
            Target App Credentials <span className="text-slate-400 font-medium">(Optional)</span>
          </h3>
          <p className="text-[11px] text-slate-400 mb-4 leading-relaxed">
            If the target web application requires an active login to view the requirements pages, provide test account credentials.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-600 block" htmlFor="username">Username / Email</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <User size={14} />
                </span>
                <input
                  type="text"
                  id="username"
                  placeholder="e.g. qa_test_user"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={loading}
                  className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 focus:border-indigo-500 rounded-lg text-xs transition outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-600 block" htmlFor="password">Password</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <Lock size={14} />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  className="w-full pl-9 pr-10 py-2 bg-white border border-slate-200 focus:border-indigo-500 rounded-lg text-xs font-mono transition outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                  id="toggle-pwd-visibility-btn"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Submit & Footer Actions */}
        <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="text-xs font-semibold px-4 py-2.5 hover:bg-slate-50 text-slate-500 rounded-xl transition"
            id="cancel-submission-btn"
          >
            Cancel
          </button>
          
          <button
            type="submit"
            disabled={loading}
            className={`inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-xl text-white transition ${
              loading 
                ? 'bg-indigo-400 cursor-not-allowed' 
                : 'bg-indigo-600 hover:bg-indigo-700 shadow-sm'
            }`}
            id="submit-run-btn"
          >
            {loading ? (
              <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Play size={12} />
            )}
            {loading ? 'Launching QA Run...' : 'Start QA Run'}
          </button>
        </div>
      </form>
    </div>
  );
}
