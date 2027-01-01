import React, { useState } from 'react';
import {
  Copy,
  DatabaseBackup,
  Download,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  BackupItem,
  DepartmentItem,
  ProjectItem,
  Role,
  UserProfile,
  WorkspaceMember,
  WorkspaceSummary,
} from '../types.ts';

interface Props {
  user: UserProfile;
  workspace: WorkspaceSummary;
  members: WorkspaceMember[];
  departments: DepartmentItem[];
  projects: ProjectItem[];
  backups: BackupItem[];
  onRefresh: () => Promise<void>;
}

export const WorkspaceSettingsView: React.FC<Props> = ({
  user,
  workspace,
  members,
  departments,
  projects,
  backups,
  onRefresh,
}) => {
  const isAdmin = workspace.role === 'admin';
  const isManager = isAdmin || workspace.role === 'manager';

  const [fullName, setFullName] = useState(user.fullName);
  const [jobTitle, setJobTitle] = useState(user.jobTitle);
  const [approachingHours, setApproachingHours] = useState(
    workspace.reminderApproachingHours || 24,
  );
  const [dailyBackup, setDailyBackup] = useState(workspace.dailyBackupEnabled);
  const [newDept, setNewDept] = useState('');
  const [newProject, setNewProject] = useState('');
  const [newProjectDept, setNewProjectDept] = useState(departments[0]?.name || 'Operations');
  const [newWsName, setNewWsName] = useState('');
  const [newWsType, setNewWsType] = useState('Corporate Office');
  const [joinCode, setJoinCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const showOk = (text: string) => setStatusMsg({ kind: 'ok', text });
  const showErr = (text: string) => setStatusMsg({ kind: 'err', text });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: fullName.trim(), jobTitle: jobTitle.trim() }),
      });
      if (!res.ok) throw new Error('Could not save profile.');
      showOk('Profile updated.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWorkspace = async () => {
    setBusy(true);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          reminderApproachingHours: Number(approachingHours),
          dailyBackupEnabled: dailyBackup,
        }),
      });
      if (!res.ok) throw new Error('Could not update workspace settings.');
      showOk('Workspace reminder and backup settings saved.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    setBusy(true);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ regenerateInviteCode: true }),
      });
      if (!res.ok) throw new Error('Failed to regenerate invite code.');
      showOk('Invite code regenerated.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (memberId: number, role: Role) => {
    try {
      const res = await authFetch(
        `/api/workspaces/${workspace.id}/members/${memberId}`,
        { method: 'PATCH', body: JSON.stringify({ role }) },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update role.');
      showOk('Member role updated.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDept.trim()) return;
    const res = await authFetch(`/api/workspaces/${workspace.id}/departments`, {
      method: 'POST',
      body: JSON.stringify({ name: newDept.trim() }),
    });
    if (res.ok) {
      setNewDept('');
      showOk('Department added.');
      await onRefresh();
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProject.trim()) return;
    const res = await authFetch(`/api/workspaces/${workspace.id}/projects`, {
      method: 'POST',
      body: JSON.stringify({ name: newProject.trim(), department: newProjectDept }),
    });
    if (res.ok) {
      setNewProject('');
      showOk('Project added.');
      await onRefresh();
    }
  };

  const handleRunBackup = async () => {
    setBusy(true);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}/backups`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Backup creation failed.');
      showOk('Manual database backup snapshot saved.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async (backupId: number) => {
    try {
      const res = await authFetch(`/api/backups/${backupId}/download`);
      if (!res.ok) throw new Error('Backup download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `workupdate-backup-${backupId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWsName.trim(), organizationType: newWsType }),
      });
      if (!res.ok) throw new Error('Failed to create workspace.');
      setNewWsName('');
      showOk('New workspace created.');
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/workspaces/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: joinCode.trim().toUpperCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Invite code not found.');
      setJoinCode('');
      showOk(`Joined workspace: ${data.name}`);
      await onRefresh();
    } catch (err: unknown) {
      showErr(err instanceof Error ? err.message : 'Failed to join.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
          Workspace & Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {workspace.name} · {workspace.organizationType} · Your role:{' '}
          <span className="capitalize font-medium text-[#0F2447]">{workspace.role}</span>
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Profile */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-[#0F2447]">My Profile</h2>
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="mt-4 grid gap-4 sm:grid-cols-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Job Title
            </label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Operations Coordinator"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#0F2447] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16325C] transition disabled:opacity-60"
          >
            Save Profile
          </button>
        </form>
      </section>

      {/* Invite & Members */}
      {isManager && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2447]">
                Team Members & Invite Code
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Share the invite code so colleagues can join this workspace.
              </p>
            </div>
            {workspace.inviteCode && (
              <div className="flex items-center gap-2">
                <span className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-sm font-semibold tracking-wider text-[#0F2447]">
                  {workspace.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(workspace.inviteCode || '');
                    showOk('Invite code copied to clipboard.');
                  }}
                  aria-label="Copy invite code"
                  className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50"
                >
                  <Copy className="h-4 w-4" />
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleRegenerateInvite()}
                    aria-label="Regenerate invite code"
                    className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-6 pr-3">Name</th>
                  <th className="px-3 py-3">Email</th>
                  <th className="px-3 py-3">Department</th>
                  <th className="py-3 pl-3 pr-6 text-right">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pl-6 pr-3 font-medium text-slate-900">
                      {m.fullName || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{m.email}</td>
                    <td className="px-3 py-3 text-slate-600">{m.department}</td>
                    <td className="py-3 pl-3 pr-6 text-right">
                      {isAdmin && m.userId !== workspace.ownerUserId ? (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            void handleRoleChange(m.id, e.target.value as Role)
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize"
                        >
                          <option value="employee">Employee</option>
                          <option value="manager">Manager</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium capitalize text-slate-700">
                          {m.role}
                          {m.userId === workspace.ownerUserId ? ' · Owner' : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Departments & Projects */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2447]">Departments</h2>
          <p className="mt-1 text-xs text-slate-500">
            {departments.map((d) => d.name).join(' · ') || 'None added yet'}
          </p>
          {isManager && (
            <form onSubmit={(e) => void handleAddDept(e)} className="mt-4 flex gap-2">
              <input
                type="text"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                placeholder="New department name"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F2447] px-3 py-2 text-xs font-semibold text-white hover:bg-[#16325C]"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2447]">Projects</h2>
          <p className="mt-1 text-xs text-slate-500">
            {projects.map((p) => p.name).join(' · ') || 'None added yet'}
          </p>
          <form onSubmit={(e) => void handleAddProject(e)} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newProject}
              onChange={(e) => setNewProject(e.target.value)}
              placeholder="New project name"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
            />
            <select
              value={newProjectDept}
              onChange={(e) => setNewProjectDept(e.target.value)}
              aria-label="Project department"
              className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-[#0F2447] px-3 py-2 text-xs font-semibold text-white hover:bg-[#16325C]"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        </section>
      </div>

      {/* Admin Reminder & Automated Backup Panel */}
      {isAdmin && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2447]">
                Reminder Rules & Automated Backups
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily backups run automatically at 02:00 UTC and retain the latest 30 snapshots.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunBackup()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2447] hover:bg-slate-50 whitespace-nowrap"
            >
              <DatabaseBackup className="h-4 w-4" />
              Run Backup Now
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span>Approaching deadline alert (hours before):</span>
              <input
                type="number"
                min={1}
                max={168}
                value={approachingHours}
                onChange={(e) => setApproachingHours(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={dailyBackup}
                onChange={(e) => setDailyBackup(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F2447]"
              />
              Enable automatic daily backup
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveWorkspace()}
              className="rounded-lg bg-[#0F2447] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16325C]"
            >
              Save Settings
            </button>
          </div>

          {backups.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Recent Backup Snapshots
              </div>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {backups.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
                  >
                    <div className="text-slate-700 tabular-nums">
                      <span className="font-medium capitalize">
                        {b.backupType === 'auto_daily' ? 'Automatic Daily' : 'Manual'}
                      </span>{' '}
                      · {b.taskCount} tasks · {b.memberCount} members ·{' '}
                      {(b.sizeBytes / 1024).toFixed(1)} KB ·{' '}
                      {new Date(b.createdAt).toLocaleString()}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadBackup(b.id)}
                      className="inline-flex items-center gap-1 font-medium text-[#0F2447] hover:underline whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Create / Join additional workspaces */}
      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={(e) => void handleCreateWorkspace(e)}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-[#0F2447]">
            Create Another Workspace
          </h2>
          <input
            type="text"
            value={newWsName}
            onChange={(e) => setNewWsName(e.target.value)}
            placeholder="Workspace name"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
          />
          <div className="flex gap-2">
            <select
              value={newWsType}
              onChange={(e) => setNewWsType(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option>Corporate Office</option>
              <option>Factory / Manufacturing</option>
              <option>School / College</option>
              <option>Clinic / Hospital</option>
              <option>Personal Workspace</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0F2447] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16325C]"
            >
              Create
            </button>
          </div>
        </form>

        <form
          onSubmit={(e) => void handleJoinWorkspace(e)}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-[#0F2447]">
            Join Another Workspace
          </h2>
          <p className="text-xs text-slate-500">
            Enter an 8-character invite code shared by another workspace admin.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="INVITE CODE"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase tracking-wider focus:border-[#0F2447] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2447] hover:bg-slate-50"
            >
              Join
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
