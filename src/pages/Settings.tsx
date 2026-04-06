import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { githubService } from '../services/githubService';
import { noteService } from '../services/noteService';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { 
  Github, 
  Cloud, 
  Moon, 
  Sun, 
  Bell, 
  Shield, 
  RefreshCw, 
  Download,
  Check,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { cn } from '../lib/utils';

export default function Settings() {
  const { profile, refreshProfile } = useAuth();
  const [githubToken, setGithubToken] = useState(profile?.githubToken || '');
  const [githubRepo, setGithubRepo] = useState(profile?.githubRepo || '');
  const [loading, setLoading] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSaveGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setLoading(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        githubToken,
        githubRepo,
      });
      await refreshProfile();
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleBackup = async () => {
    if (!profile?.githubToken || !profile?.githubRepo) {
      setError('Please configure GitHub settings first');
      return;
    }
    setBackupLoading(true);
    setError('');
    try {
      const notes = await noteService.getNotesForBackup(profile.uid);
      await githubService.backupNotes(profile.githubToken, profile.githubRepo, notes);
      await updateDoc(doc(db, 'users', profile.uid), {
        lastBackup: new Date().toISOString()
      });
      await refreshProfile();
      alert('Backup successful!');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBackupLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-800">Settings</h1>
        <p className="text-slate-500 mt-1">Configure your app preferences and integrations</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* GitHub Integration */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-100 p-8 shadow-sm">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-slate-900 text-white rounded-2xl flex items-center justify-center">
                <Github className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-800">GitHub Backup</h2>
                <p className="text-sm text-slate-500">Auto-backup your notes to GitHub</p>
              </div>
            </div>

            <form onSubmit={handleSaveGithub} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Personal Access Token</label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="ghp_xxxxxxxxxxxx"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Repository (username/repo)</label>
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="username/notes-backup"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              
              <div className="pt-4 flex items-center justify-between">
                <button
                  type="submit"
                  disabled={loading}
                  className={cn(
                    "px-6 py-3 rounded-xl font-semibold transition-all flex items-center gap-2",
                    success ? "bg-green-500 text-white" : "bg-slate-900 text-white hover:bg-black"
                  )}
                >
                  {loading ? <Loader2 className="animate-spin w-5 h-5" /> : (success ? <Check className="w-5 h-5" /> : 'Save Config')}
                </button>
                
                <button
                  type="button"
                  onClick={handleBackup}
                  disabled={backupLoading}
                  className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {backupLoading ? <Loader2 className="animate-spin w-5 h-5" /> : <RefreshCw className="w-5 h-5" />}
                  Backup Now
                </button>
              </div>
              {error && (
                <div className="mt-4 p-4 bg-red-50 text-red-600 rounded-xl text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </div>
              )}
              {profile?.lastBackup && (
                <p className="text-xs text-slate-400 mt-2">
                  Last backup: {new Date(profile.lastBackup).toLocaleString()}
                </p>
              )}
            </form>
          </div>

          <div className="bg-white rounded-3xl border border-slate-100 p-8 shadow-sm">
            <h2 className="text-xl font-bold text-slate-800 mb-6">Appearance</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                <div className="flex items-center gap-3">
                  <Moon className="w-5 h-5 text-slate-600" />
                  <span className="font-medium text-slate-700">Dark Mode</span>
                </div>
                <div className="w-12 h-6 bg-slate-200 rounded-full relative cursor-pointer">
                  <div className="absolute left-1 top-1 w-4 h-4 bg-white rounded-full shadow-sm"></div>
                </div>
              </div>
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                <div className="flex items-center gap-3">
                  <Bell className="w-5 h-5 text-slate-600" />
                  <span className="font-medium text-slate-700">Notifications</span>
                </div>
                <div className="w-12 h-6 bg-indigo-600 rounded-full relative cursor-pointer">
                  <div className="absolute right-1 top-1 w-4 h-4 bg-white rounded-full shadow-sm"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Security & Data */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-100 p-8 shadow-sm">
            <h2 className="text-xl font-bold text-slate-800 mb-6">Security</h2>
            <div className="space-y-4">
              <button className="w-full flex items-center justify-between p-4 hover:bg-slate-50 rounded-2xl transition-all group">
                <div className="flex items-center gap-3">
                  <Shield className="w-5 h-5 text-indigo-600" />
                  <span className="font-medium text-slate-700">Change PIN Lock</span>
                </div>
                <Download className="w-4 h-4 text-slate-300 group-hover:text-slate-600" />
              </button>
              <button className="w-full flex items-center justify-between p-4 hover:bg-slate-50 rounded-2xl transition-all group">
                <div className="flex items-center gap-3">
                  <RefreshCw className="w-5 h-5 text-indigo-600" />
                  <span className="font-medium text-slate-700">Two-Factor Auth</span>
                </div>
                <Download className="w-4 h-4 text-slate-300 group-hover:text-slate-600" />
              </button>
            </div>
          </div>

          <div className="bg-indigo-600 rounded-3xl p-8 text-white shadow-xl shadow-indigo-100">
            <h2 className="text-xl font-bold mb-2">Cloud Storage</h2>
            <p className="text-indigo-100 text-sm mb-6">You are currently using 12MB of 5GB free storage.</p>
            <div className="w-full h-2 bg-indigo-400/30 rounded-full mb-8 overflow-hidden">
              <div className="w-[15%] h-full bg-white rounded-full"></div>
            </div>
            <button className="w-full py-3 bg-white text-indigo-600 rounded-xl font-bold hover:bg-indigo-50 transition-all">
              Upgrade Storage
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
