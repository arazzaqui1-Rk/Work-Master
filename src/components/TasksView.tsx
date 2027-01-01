import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { DepartmentItem, Role, TaskItem } from '../types.ts';

interface Props {
  tasks: TaskItem[];
  scope: 'mine' | 'team';
  onScopeChange: (scope: 'mine' | 'team') => void;
  userRole: Role;
  currentUserId: number;
  departments: DepartmentItem[];
  loading: boolean;
  onNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (task: TaskItem) => Promise<void>;
  onToggleComplete: (task: TaskItem) => Promise<void>;
}

function statusLabel(t: TaskItem): string {
  if (t.status === 'completed') return 'Completed';
  if (t.isOverdue) return 'Overdue';
  if (t.status === 'in_progress') return 'In Progress';
  return 'Pending';
}

function statusClass(t: TaskItem): string {
  if (t.status === 'completed') return 'text-emerald-700 font-medium';
  if (t.isOverdue) return 'text-red-700 font-semibold';
  if (t.status === 'in_progress') return 'text-blue-700 font-medium';
  return 'text-amber-700 font-medium';
}

function priorityClass(p: string): string {
  if (p === 'urgent') return 'text-red-700 font-semibold';
  if (p === 'high') return 'text-amber-700 font-medium';
  if (p === 'medium') return 'text-slate-700';
  return 'text-slate-500';
}

export const TasksView: React.FC<Props> = ({
  tasks,
  scope,
  onScopeChange,
  userRole,
  currentUserId,
  departments,
  loading,
  onNewTask,
  onEditTask,
  onDeleteTask,
  onToggleComplete,
}) => {
  const canViewTeam = userRole === 'admin' || userRole === 'manager';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (deptFilter !== 'all' && t.department !== deptFilter) return false;
      if (overdueOnly && !t.isOverdue) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.project.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        (t.assignee?.fullName.toLowerCase().includes(q) ?? false) ||
        (t.assignee?.email.toLowerCase().includes(q) ?? false)
      );
    });
  }, [tasks, search, statusFilter, priorityFilter, deptFilter, overdueOnly]);

  const deptOptions = useMemo(() => {
    const names = new Set(departments.map((d) => d.name));
    tasks.forEach((t) => names.add(t.department));
    return Array.from(names).sort();
  }, [departments, tasks]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
            {scope === 'team' ? 'Team Work Updates' : 'My Work Updates'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track deadlines, attach supporting files, update remarks, and complete tasks.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {canViewTeam && (
            <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => onScopeChange('mine')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  scope === 'mine'
                    ? 'bg-white text-[#0F2447] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Tasks
              </button>
              <button
                type="button"
                onClick={() => onScopeChange('team')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  scope === 'team'
                    ? 'bg-white text-[#0F2447] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Team Tasks
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onNewTask}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F2447] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16325C] transition whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Update
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12 items-center">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, project, assignee…"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
          className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label="Filter by department"
          className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none"
        >
          <option value="all">All Departments</option>
          {deptOptions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <label className="md:col-span-2 flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
          />
          Overdue only
        </label>
      </div>

      {/* Data table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            <div className="h-8 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-8 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-8 w-full animate-pulse rounded bg-slate-100" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              No matching work updates found.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your filters or add a new task update.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3">Task & Project</th>
                  <th className="px-3 py-3">Department</th>
                  <th className="px-3 py-3">Assignee</th>
                  <th className="px-3 py-3">Priority</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Deadline</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => {
                  const canDelete =
                    t.createdByUserId === currentUserId ||
                    (!t.isPrivate && canViewTeam);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50/80 transition align-middle"
                    >
                      <td className="py-3 pl-5 pr-3 max-w-[280px]">
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          className="font-semibold text-slate-900 hover:text-[#0F2447] text-left truncate block w-full"
                        >
                          {t.title}
                        </button>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 truncate">
                          <span>{t.project}</span>
                          {t.isPrivate && (
                            <span className="inline-flex items-center gap-0.5 text-slate-500">
                              · <Lock className="h-3 w-3" /> Private
                            </span>
                          )}
                          {t.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 tabular-nums">
                              · <Paperclip className="h-3 w-3" />
                              {t.attachments.length}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                        {t.department}
                      </td>
                      <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                        {t.assignee?.fullName || t.assignee?.email || '—'}
                      </td>
                      <td className={`px-3 py-3 capitalize whitespace-nowrap ${priorityClass(t.priority)}`}>
                        {t.priority}
                      </td>
                      <td className={`px-3 py-3 whitespace-nowrap ${statusClass(t)}`}>
                        {statusLabel(t)}
                      </td>
                      <td
                        className={`px-3 py-3 font-mono text-xs tabular-nums whitespace-nowrap ${
                          t.isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {new Date(t.deadlineDate).toISOString().slice(0, 10)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void onToggleComplete(t)}
                            title={t.status === 'completed' ? 'Reopen task' : 'Mark completed'}
                            aria-label={t.status === 'completed' ? 'Reopen task' : 'Mark completed'}
                            className={`rounded-md p-1.5 transition ${
                              t.status === 'completed'
                                ? 'text-emerald-700 hover:bg-emerald-50'
                                : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditTask(t)}
                            title="Edit task"
                            aria-label="Edit task"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F2447] transition"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void onDeleteTask(t)}
                              title="Delete task"
                              aria-label="Delete task"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
