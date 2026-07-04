import { useState, useEffect } from 'react';
import { Database, AlertTriangle, CheckCircle, HelpCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DBConfigStatus } from '../types';

export default function DBStatusBanner() {
  const [status, setStatus] = useState<DBConfigStatus>({ connected: false, isMock: true });
  const [loading, setLoading] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  const fetchStatus = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/db-status', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch (err) {
      console.error('Error fetching database status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6" id="db-status-banner-container">
      <div className={`p-4 rounded-xl border ${
        status.connected 
          ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800' 
          : 'bg-amber-50/80 border-amber-200 text-amber-800'
      } flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all shadow-sm`}>
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg mt-0.5 ${
            status.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
          }`}>
            {status.connected ? <Database size={20} /> : <AlertTriangle size={20} />}
          </div>
          <div>
            <h4 className="font-semibold text-sm flex items-center gap-2">
              {status.connected ? 'Connected to MongoDB Atlas' : 'Running in Local Mock Mode'}
              {loading && <RefreshCw size={12} className="animate-spin text-gray-400" />}
            </h4>
            <p className="text-xs opacity-90 mt-0.5">
              {status.connected 
                ? 'Your test runs are safely persisted to a secure cloud database.' 
                : 'Runs are stored in temporary memory and will reset when the server restarts. No MONGODB_URI found.'}
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2 self-stretch md:self-auto justify-end">
          {!status.connected && (
            <button 
              onClick={() => setShowGuide(!showGuide)}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg text-amber-900 transition"
              id="toggle-mongodb-guide-btn"
            >
              <HelpCircle size={14} />
              {showGuide ? 'Hide Setup Guide' : 'How to connect MongoDB'}
            </button>
          )}
          <button 
            onClick={fetchStatus}
            title="Refresh status"
            className="p-1.5 hover:bg-black/5 rounded-lg transition text-gray-500 hover:text-gray-700"
            id="refresh-db-status-btn"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {showGuide && !status.connected && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden mt-2"
            id="mongodb-setup-guide-card"
          >
            <div className="bg-slate-900 text-slate-100 border border-slate-800 rounded-xl p-6 shadow-md text-sm leading-relaxed">
              <h3 className="text-base font-bold text-slate-50 mb-3 flex items-center gap-2">
                <Database className="text-emerald-400" size={18} />
                MongoDB Atlas Setup Guide
              </h3>
              <p className="text-slate-400 mb-4 text-xs">
                Follow these simple steps to hook up your own persistent MongoDB database for QA-Agent:
              </p>
              
              <ol className="space-y-3.5 list-decimal list-inside text-slate-300">
                <li className="pl-1">
                  <span className="font-semibold text-slate-50">Create an Atlas Account:</span> Head to{' '}
                  <a 
                    href="https://www.mongodb.com/cloud/atlas/register" 
                    target="_blank" 
                    rel="noreferrer" 
                    className="text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    MongoDB Atlas <ExternalLink size={12} />
                  </a>{' '}
                  and sign up for a free account. Create a free shared M0 database cluster.
                </li>
                <li className="pl-1">
                  <span className="font-semibold text-slate-50">Set Network Access & Database User:</span> Under "Network Access" in your Atlas Console, allow access from anywhere (IP <code className="bg-slate-800 text-emerald-400 px-1 py-0.5 rounded text-xs">0.0.0.0/0</code>). Under "Database Access", create a user with read/write credentials.
                </li>
                <li className="pl-1">
                  <span className="font-semibold text-slate-50">Get your connection string:</span> Click "Connect" on your Cluster dashboard, choose "Drivers" (Node.js), and copy the provided URI (e.g., <code className="bg-slate-800 text-emerald-400 px-1 py-0.5 rounded text-xs font-mono">mongodb+srv://username:&lt;password&gt;@cluster0.xxxx.mongodb.net/qa-agent?...</code>). Replace <code className="text-emerald-400 font-semibold">&lt;password&gt;</code> with your database user password.
                </li>
                <li className="pl-1">
                  <span className="font-semibold text-slate-50">Configure Secrets in AI Studio:</span> 
                  <p className="text-slate-400 text-xs mt-1 ml-5">
                    Open the **Settings / Secrets** panel in the AI Studio sidebar or top header, add a secret named <code className="text-emerald-400 font-semibold">MONGODB_URI</code>, and paste your connection string.
                  </p>
                </li>
                <li className="pl-1">
                  <span className="font-semibold text-slate-50">Restart Server:</span> Click the restart button or refresh the page to allow the server to boot up with the new variables and establish the database connection!
                </li>
              </ol>

              <div className="mt-5 p-3.5 bg-emerald-950/40 border border-emerald-900/60 rounded-lg text-emerald-300 text-xs flex items-start gap-2">
                <CheckCircle size={16} className="mt-0.5 shrink-0" />
                <span>Once configured, your QA-Agent application is fully persistent across all client reloads!</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
