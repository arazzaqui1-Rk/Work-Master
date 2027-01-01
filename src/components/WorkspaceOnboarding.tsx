import React, { useState } from 'react';
import { Building2, KeyRound, LogOut } from 'lucide-react';
import { authFetch, logOut } from '../lib/firebase.ts';

interface Props {
  userName: string;
  onComplete: () => Promise<void>;
}

export const WorkspaceOnboarding: React.FC<Props> = ({ userName, onComplete }) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [organizationType, setOrganizationType] = useState('Corporate Office');
  const [defaultDepartment, setDefaultDepartment] = useState('Operations');
  const [description, setDescription] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [joinDept, setJoinDept] = useState('Operations');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authFetch('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          organizationType,
          defaultDepartment: defaultDepartment.trim() || 'Operations',
          description: description.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not create workspace.');
      }
      await onComplete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authFetch('/api/workspaces/join', {
        method: 'POST',
        body: JSON.stringify({
          inviteCode: inviteCode.trim().toUpperCase(),
          department: joinDept.trim() || 'General',
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Invalid invite code.');
      }
      await onComplete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not join workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/src/assets/images/workupdate_app_icon_1798810037044.jpg"
            alt="WorkUpdate"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover border border-slate-200"
          />
          <span className="font-display text-lg font-bold text-[#0F2447]">
            WorkUpdate
          </span>
        </div>
        <button
          type="button"
          onClick={() => void logOut()}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-12">
        <h1 className="text-2xl font-bold text-[#0F2447]">
          Welcome, {userName || 'Team Member'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Create your own private workspace or join your organization using an invite code.
        </p>

        <div className="mt-6 inline-flex rounded-lg bg-slate-200/70 p-1 w-full">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setError('');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition ${
              tab === 'create'
                ? 'bg-white text-[#0F2447] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="h-4 w-4" />
            Create Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError('');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition ${
              tab === 'join'
                ? 'bg-white text-[#0F2447] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="h-4 w-4" />
            Join with Code
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {tab === 'create' ? (
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Workspace Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Horizon Manufacturing Ltd."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Organization Type
                  </label>
                  <select
                    value={organizationType}
                    onChange={(e) => setOrganizationType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                  >
                    <option>Corporate Office</option>
                    <option>Factory / Manufacturing</option>
                    <option>School / College</option>
                    <option>Clinic / Hospital</option>
                    <option>Retail / Business</option>
                    <option>Agency / Services</option>
                    <option>Personal Workspace</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Your Department
                  </label>
                  <input
                    type="text"
                    value={defaultDepartment}
                    onChange={(e) => setDefaultDepartment(e.target.value)}
                    placeholder="Operations"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Daily task tracking for our team."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0F2447] py-2.5 text-sm font-semibold text-white hover:bg-[#16325C] transition disabled:opacity-60"
              >
                {busy ? 'Creating workspace…' : 'Create Workspace as Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Invite Code
                </label>
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="e.g., A1B2C3D4"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Your Department
                </label>
                <input
                  type="text"
                  value={joinDept}
                  onChange={(e) => setJoinDept(e.target.value)}
                  placeholder="Operations"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0F2447] py-2.5 text-sm font-semibold text-white hover:bg-[#16325C] transition disabled:opacity-60"
              >
                {busy ? 'Joining…' : 'Join Workspace'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
