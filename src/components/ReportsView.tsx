import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import {
  exportTasksToCsv,
  exportTasksToExcel,
  exportTasksToPdf,
} from '../lib/reportExports.ts';
import type {
  DepartmentItem,
  Role,
  TaskItem,
  WorkspaceMember,
} from '../types.ts';

interface Props {
  workspaceName: string;
  userRole: Role;
  myTasks: TaskItem[];
  teamTasks: TaskItem[];
  members: WorkspaceMember[];
  departments: DepartmentItem[];
}

type Preset = 'daily' | 'weekly' | 'monthly' | 'custom';

function toDayStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const ReportsView: React.FC<Props> = ({
  workspaceName,
  userRole,
  myTasks,
  teamTasks,
  members,
  departments,
}) => {
  const canViewTeam = userRole === 'admin' || userRole === 'manager';
  const [scope, setScope] = useState<'mine' | 'team'>(canViewTeam ? 'team' : 'mine');
  const [preset, setPreset] = useState<Preset>('monthly');

  const today = useMemo(() => new Date(), []);
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date(today);
    d.setDate(d.getDate() - 30);
    return toDayStr(d);
  });
  const [toDate, setToDate] = useState(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + 30);
    return toDayStr(d);
  });
  const [deptFilter, setDeptFilter] = useState('all');
  const [employeeFilter, setEmployeeFilter] = useState('all');

  const applyPreset = (p: Preset) => {
    setPreset(p);
    const now = new Date();
    if (p === 'daily') {
      const day = toDayStr(now);
      setFromDate(day);
      setToDate(day);
    } else if (p === 'weekly') {
      const start = new Date(now);
      start.setDate(now.getDate() - 7);
      setFromDate(toDayStr(start));
      setToDate(toDayStr(now));
    } else if (p === 'monthly') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setFromDate(toDayStr(start));
      setToDate(toDayStr(end));
    }
  };

  const sourceTasks = scope === 'team' && canViewTeam ? teamTasks : myTasks;

  const filteredTasks = useMemo(() => {
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00.000Z`).getTime() : -Infinity;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999Z`).getTime() : Infinity;

    return sourceTasks
      .filter((t) => {
        const dlMs = new Date(t.deadlineDate).getTime();
        if (dlMs < fromMs || dlMs > toMs) return false;
        if (deptFilter !== 'all' && t.department !== deptFilter) return false;
        if (employeeFilter !== 'all' && String(t.assigneeUserId) !== employeeFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(a.deadlineDate).getTime() - new Date(b.deadlineDate).getTime());
  }, [sourceTasks, fromDate, toDate, deptFilter, employeeFilter]);

  const stats = useMemo(() => {
    const total = filteredTasks.length;
    const completed = filteredTasks.filter((t) => t.status === 'completed').length;
    const overdue = filteredTasks.filter((t) => t.isOverdue).length;
    const inProgress = filteredTasks.filter((t) => t.status === 'in_progress' && !t.isOverdue).length;
    const pending = filteredTasks.filter((t) => t.status === 'pending' && !t.isOverdue).length;
    return { total, completed, overdue, inProgress, pending };
  }, [filteredTasks]);

  const periodLabel = `${fromDate || 'Start'} to ${toDate || 'End'}`;
  const filenameBase = `workupdate-report-${preset}-${toDayStr(new Date())}`;

  const deptOptions = useMemo(() => {
    const set = new Set(departments.map((d) => d.name));
    sourceTasks.forEach((t) => set.add(t.department));
    return Array.from(set).sort();
  }, [departments, sourceTasks]);

  return (
    <div className="space-y-6 print-container">
      {/* Print-only letterhead */}
      <div className="print-only border-b-2 border-[#0F2447] pb-4 mb-4">
        <h1 className="text-2xl font-bold text-[#0F2447]">
          WorkUpdate – Work Management Report
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Workspace: {workspaceName} · Period: {periodLabel} · Generated:{' '}
          {toDayStr(new Date())}
        </p>
      </div>

      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
            Reports & Exports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate daily, weekly, and monthly reports with PDF, Excel, CSV, and print layouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportTasksToPdf(filteredTasks, workspaceName, periodLabel, filenameBase)
            }
            disabled={filteredTasks.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2447] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16325C] disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => exportTasksToExcel(filteredTasks, filenameBase)}
            disabled={filteredTasks.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportTasksToCsv(filteredTasks, filenameBase)}
            disabled={filteredTasks.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
            {(['daily', 'weekly', 'monthly', 'custom'] as Preset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPreset(p)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                  preset === p
                    ? 'bg-white text-[#0F2447] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {canViewTeam && (
            <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  scope === 'mine'
                    ? 'bg-white text-[#0F2447] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Work
              </button>
              <button
                type="button"
                onClick={() => setScope('team')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  scope === 'team'
                    ? 'bg-white text-[#0F2447] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Team Work
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0F2447] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0F2447] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Department
            </label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
            >
              <option value="all">All Departments</option>
              {deptOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Employee
            </label>
            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              disabled={!canViewTeam || scope === 'mine'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#0F2447] focus:outline-none"
            >
              <option value="all">All Employees</option>
              {members.map((m) => (
                <option key={m.userId} value={String(m.userId)}>
                  {m.fullName || m.email}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Report summary strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#0F2447] tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Completed</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.completed}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">In Progress</div>
          <div className="mt-1 font-display text-2xl font-bold text-blue-700 tabular-nums">
            {stats.inProgress}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pending</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {stats.pending}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Overdue</div>
          <div className="mt-1 font-display text-2xl font-bold text-red-700 tabular-nums">
            {stats.overdue}
          </div>
        </div>
      </div>

      {/* Printable table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-5 pr-3">Task</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Assignee</th>
                <th className="px-3 py-3">Priority</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Start</th>
                <th className="px-3 py-3">Deadline</th>
                <th className="py-3 pl-3 pr-5">Remarks / Next Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.map((t) => (
                <tr key={t.id} className="align-top">
                  <td className="py-3 pl-5 pr-3">
                    <div className="font-semibold text-slate-900">{t.title}</div>
                    <div className="text-xs text-slate-500">{t.project}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                    {t.department}
                  </td>
                  <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                    {t.assignee?.fullName || t.assignee?.email || '—'}
                  </td>
                  <td className="px-3 py-3 capitalize text-slate-700 whitespace-nowrap">
                    {t.priority}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span
                      className={
                        t.status === 'completed'
                          ? 'text-emerald-700 font-medium'
                          : t.isOverdue
                            ? 'text-red-700 font-semibold'
                            : t.status === 'in_progress'
                              ? 'text-blue-700 font-medium'
                              : 'text-amber-700 font-medium'
                      }
                    >
                      {t.status === 'completed'
                        ? 'Completed'
                        : t.isOverdue
                          ? 'Overdue'
                          : t.status === 'in_progress'
                            ? 'In Progress'
                            : 'Pending'}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                    {new Date(t.startDate).toISOString().slice(0, 10)}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                    {new Date(t.deadlineDate).toISOString().slice(0, 10)}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-xs text-slate-600 max-w-[240px]">
                    {t.nextActions || t.remarks || '—'}
                  </td>
                </tr>
              ))}
              {filteredTasks.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-500">
                    No tasks match the selected date range and filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
