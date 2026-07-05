import { useState, useEffect } from 'react';
import { 
  Play, 
  LayoutDashboard, 
  Sparkles, 
  ShieldAlert, 
  Database,
  Terminal,
  RefreshCw,
  Layers
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io } from 'socket.io-client';

import { Run } from './types';
import DBStatusBanner from './components/DBStatusBanner';
import Dashboard from './components/Dashboard';
import NewRunForm from './components/NewRunForm';
import RunDetail from './components/RunDetail';
import RequirementSources from './components/RequirementSources';

export default function App() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [currentView, setCurrentView] = useState<'dashboard' | 'new-run' | 'detail' | 'requirements'>('dashboard');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);

  const fetchRuns = async () => {
    try {
      setLoadingRuns(true);
      setRunsError(null);
      const res = await fetch('/api/runs', { credentials: 'include' });
      if (!res.ok) {
        let errMsg = 'Failed to retrieve past test runs from API.';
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
          `Server returned a non-JSON response (Status ${res.status}) of type "${contentType}".\n` +
          `Raw response preview: ${rawText.substring(0, 300)}`
        );
      }

      setRuns(data);
    } catch (err: any) {
      console.error(err);
      setRunsError(err.message || 'Error fetching runs.');
    } finally {
      setLoadingRuns(false);
    }
  };

  useEffect(() => {
    fetchRuns();

    // Setup real-time updates via Socket.io
    const socket = io();

    socket.on('connect', () => {
      console.log('[Dashboard Socket] Connected successfully');
    });

    socket.on('run_created', (newRun: Run) => {
      setRuns((prevRuns) => {
        if (prevRuns.some(r => r._id === newRun._id)) return prevRuns;
        return [newRun, ...prevRuns];
      });
    });

    socket.on('run_updated', (updatedRun: Run) => {
      setRuns((prevRuns) => {
        return prevRuns.map(r => r._id === updatedRun._id ? updatedRun : r);
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Poll for updates on runs list when any run is in 'running' state.
  // This guarantees dashboard stat updates even if Socket.io / WebSockets are blocked.
  useEffect(() => {
    const hasRunning = runs.some(r => r.status === 'running');
    if (!hasRunning) return;

    const interval = setInterval(() => {
      fetchRuns();
    }, 4000); // Check every 4 seconds if a test is executing

    return () => clearInterval(interval);
  }, [runs]);

  const handleSelectRun = (runId: string) => {
    setSelectedRunId(runId);
    setCurrentView('detail');
  };

  const handleCreateRunSuccess = (createdRun: any) => {
    fetchRuns();
    setSelectedRunId(createdRun._id);
    setCurrentView('detail');
  };

  return (
    <div className="flex h-screen bg-[#F9FAFB] text-slate-900 overflow-hidden font-sans" id="app-root">
      {/* Sidebar - Professional Polish Style */}
      <aside className="w-64 border-r border-slate-200 bg-white flex flex-col shrink-0" id="main-sidebar">
        <div className="p-6 border-b border-slate-100">
          <div 
            className="flex items-center gap-2.5 cursor-pointer" 
            onClick={() => { setCurrentView('dashboard'); setSelectedRunId(null); }}
            id="header-logo-container"
          >
            <div className="h-8 w-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold shadow-sm">
              QA
            </div>
            <div>
              <h1 className="font-bold text-base tracking-tight text-slate-800">QA-Agent</h1>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1" id="sidebar-nav">
          <button
            onClick={() => { setCurrentView('dashboard'); setSelectedRunId(null); }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-md font-medium text-sm transition-colors ${
              currentView === 'dashboard' || currentView === 'detail'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
            id="nav-tab-dashboard"
          >
            <LayoutDashboard size={18} />
            Dashboard
          </button>

          <button
            onClick={() => { setCurrentView('requirements'); setSelectedRunId(null); }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-md font-medium text-sm transition-colors ${
              currentView === 'requirements'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
            id="nav-tab-requirements"
          >
            <Layers size={18} />
            Requirements
          </button>

          <button
            onClick={() => { setCurrentView('new-run'); setSelectedRunId(null); }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-md font-medium text-sm transition-colors ${
              currentView === 'new-run'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
            id="nav-tab-new-run"
          >
            <Play size={18} />
            New Run
          </button>
        </nav>

        <div className="p-4 mt-auto border-t border-slate-100">
          <div className="flex items-center gap-3 px-4 py-2">
            <div className="w-8 h-8 rounded-full bg-slate-200 border border-slate-300 flex items-center justify-center font-bold text-xs text-slate-600">
              AD
            </div>
            <div className="text-xs">
              <p className="font-semibold text-slate-800">Admin User</p>
              <p className="text-slate-500">Enterprise Plan</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Pane */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden" id="main-content-panel">
        {/* Header - Height 16 */}
        <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between shrink-0" id="main-header">
          <div>
            <h1 className="text-lg font-semibold text-slate-800">
              {currentView === 'dashboard' && 'Project Dashboard'}
              {currentView === 'requirements' && 'Requirements Repository'}
              {currentView === 'new-run' && 'Configure New Run'}
              {currentView === 'detail' && 'Run Detail Snapshot'}
            </h1>
            <p className="text-xs text-slate-400">
              {currentView === 'dashboard' && 'Home / Dashboard'}
              {currentView === 'requirements' && 'Home / Requirements'}
              {currentView === 'new-run' && 'Home / New Run'}
              {currentView === 'detail' && 'Home / Run Detail'}
            </p>
          </div>

          <div className="flex items-center gap-4">
            <span className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1 rounded-full font-medium">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
              System Online
            </span>
            {currentView === 'dashboard' && (
              <button 
                onClick={() => setCurrentView('new-run')}
                className="bg-indigo-600 text-white px-4 py-2 rounded-md text-sm font-medium shadow-sm hover:bg-indigo-700 transition"
              >
                + Create New Run
              </button>
            )}
            {currentView !== 'dashboard' && (
              <button 
                onClick={() => { setCurrentView('dashboard'); setSelectedRunId(null); }}
                className="bg-slate-100 hover:bg-slate-250 border border-slate-200 text-slate-700 px-4 py-2 rounded-md text-sm font-medium transition"
              >
                Back to Dashboard
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Container Body */}
        <div className="flex-1 overflow-y-auto p-6" id="main-scrollable-container">
          {/* Persistent Database Banner Status */}
          <DBStatusBanner />

          {runsError && (
            <div className="mb-6" id="app-error-banner-container">
              <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2">
                  <ShieldAlert size={16} className="text-red-500" />
                  {runsError}
                </span>
                <button 
                  onClick={fetchRuns}
                  className="px-2.5 py-1 bg-red-100 hover:bg-red-200 border border-red-300 rounded text-red-900 transition flex items-center gap-1"
                  id="retry-fetch-runs-btn"
                >
                  <RefreshCw size={12} /> Retry
                </button>
              </div>
            </div>
          )}

          {/* View Router Section with Framer Motion Page Transition */}
          <AnimatePresence mode="wait">
            {currentView === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.18 }}
              >
                {loadingRuns && runs.length === 0 ? (
                  <div className="py-16 text-center" id="dashboard-loading-spinner">
                    <span className="inline-block w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4" />
                    <p className="text-sm font-semibold text-slate-500">Loading your test suite dashboard...</p>
                  </div>
                ) : (
                  <Dashboard
                    runs={runs}
                    onSelectRun={handleSelectRun}
                    onNavigateToNewRun={() => setCurrentView('new-run')}
                  />
                )}
              </motion.div>
            )}

            {currentView === 'new-run' && (
              <motion.div
                key="new-run"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.18 }}
              >
                <NewRunForm
                  onSuccess={handleCreateRunSuccess}
                  onCancel={() => setCurrentView('dashboard')}
                  onNavigateToSources={() => setCurrentView('requirements')}
                />
              </motion.div>
            )}

            {currentView === 'requirements' && (
              <motion.div
                key="requirements"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.18 }}
              >
                <RequirementSources
                  onNavigateToNewRun={() => setCurrentView('new-run')}
                />
              </motion.div>
            )}

            {currentView === 'detail' && selectedRunId && (
              <motion.div
                key="detail"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.18 }}
              >
                <RunDetail
                  runId={selectedRunId}
                  onBack={() => { setCurrentView('dashboard'); setSelectedRunId(null); }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
