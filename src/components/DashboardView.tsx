import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TaskItem } from '../types.ts';

interface Props {
  userName: string;
  workspaceName: string;
  tasks: TaskItem[];
  onNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onToggleComplete: (task: TaskItem) => Promise<void>;
  onNavigateTasks: () => void;
}

function statusText(t: TaskItem): string {
  if (t.status === 'completed') return 'Completed';
  if (t.isOverdue) return 'Overdue';
  if (t.status === 'in_progress') return 'In Progress';
  return 'Pending';
}

function statusColor(t: TaskItem): string {
  if (t.status === 'completed') return 'text-emerald-700';
  if (t.isOverdue) return 'text-red-700 font-semibold';
  if (t.status === 'in_progress') return 'text-blue-700';
  return 'text-amber-700';
}

export const DashboardView: React.FC<Props> = ({
  userName,
  workspaceName,
  tasks,
  onNewTask,
  onEditTask,
  onToggleComplete,
  onNavigateTasks,
}) => {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
  const pending = tasks.filter((t) => t.status === 'pending').length;
  const overdue = tasks.filter((t) => t.isOverdue).length;

  const overdueTasks = tasks
    .filter((t) => t.isOverdue)
    .sort((a, b) => new Date(a.deadlineDate).getTime() - new Date(b.deadlineDate).getTime())
    .slice(0, 5);

  const upcomingTasks = tasks
    .filter((t) => t.status !== 'completed' && !t.isOverdue)
    .sort((a, b) => new Date(a.deadlineDate).getTime() - new Date(b.deadlineDate).getTime())
    .slice(0, 6);

  const chartData = [
    { name: 'Pending', count: pending, color: '#D97706' },
    { name: 'In Progress', count: inProgress, color: '#2563EB' },
    { name: 'Overdue', count: overdue, color: '#DC2626' },
    { name: 'Completed', count: completed, color: '#16A34A' },
  ];

  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
            Good day, {userName || 'Team Member'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {workspaceName} · Your private work overview and upcoming deadlines
          </p>
        </div>
        <button
          type="button"
          onClick={onNewTask}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F2447] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#16325C] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Work Update
        </button>
      </div>

      {/* 4-column flat KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">My Total Tasks</div>
          <div className="mt-2 font-display text-3xl font-bold text-[#0F2447] tabular-nums">
            {total}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {completionPct}% completion rate
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">In Progress</div>
          <div className="mt-2 font-display text-3xl font-bold text-blue-700 tabular-nums">
            {inProgress}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {pending} pending start
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Overdue</div>
          <div className="mt-2 font-display text-3xl font-bold text-red-700 tabular-nums">
            {overdue}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Daily alerts active
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Completed</div>
          <div className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
            {completed}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Reminders stopped
          </div>
        </div>
      </div>

      {total === 0 ? (
        <div className="grid gap-6 rounded-xl border border-slate-200 bg-white p-8 md:grid-cols-12 items-center">
          <div className="md:col-span-5 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
            <img
              src="/src/assets/images/desk_calm_visual_1798810037497.jpg"
              alt="Clean organized desk notebook"
              referrerPolicy="no-referrer"
              className="h-52 w-full object-cover"
            />
          </div>
          <div className="md:col-span-7 space-y-3">
            <h2 className="text-xl font-bold text-[#0F2447]">
              No work updates yet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg">
              Create your first task with a start date and deadline. WorkUpdate will
              automatically track progress and send halfway, approaching, deadline-day,
              and overdue reminders until it is completed.
            </p>
            <button
              type="button"
              onClick={onNewTask}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2447] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16325C] transition"
            >
              <Plus className="h-4 w-4" />
              Log First Work Update
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Actionable deadline lists */}
          <div className="lg:col-span-7 space-y-6">
            {overdueTasks.length > 0 && (
              <section className="rounded-xl border border-red-200 bg-white overflow-hidden">
                <div className="flex items-center justify-between border-b border-red-100 bg-red-50/60 px-5 py-3.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Attention Required — Overdue Tasks
                  </div>
                  <span className="text-xs font-medium text-red-700 tabular-nums">
                    {overdueTasks.length} shown
                  </span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {overdueTasks.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          className="text-left text-sm font-semibold text-slate-900 hover:text-[#0F2447] truncate block w-full"
                        >
                          {t.title}
                        </button>
                        <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {t.department} · {t.project} · Due{' '}
                          <span className="font-medium text-red-700">
                            {new Date(t.deadlineDate).toISOString().slice(0, 10)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onToggleComplete(t)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2447]">
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  Upcoming Deadlines
                </div>
                <button
                  type="button"
                  onClick={onNavigateTasks}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2447] hover:underline"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {upcomingTasks.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-slate-500">
                  All scheduled tasks are complete.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcomingTasks.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          className="text-left text-sm font-semibold text-slate-900 hover:text-[#0F2447] truncate block w-full"
                        >
                          {t.title}
                        </button>
                        <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {t.department} · {t.project} ·{' '}
                          <span className={statusColor(t)}>{statusText(t)}</span> · Due{' '}
                          {new Date(t.deadlineDate).toISOString().slice(0, 10)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onToggleComplete(t)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        Mark Done
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Status chart */}
          <div className="lg:col-span-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 h-full flex flex-col">
              <h2 className="text-sm font-semibold text-[#0F2447]">
                Workload by Status
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Real-time breakdown of your assigned and created updates.
              </p>
              <div className="mt-6 h-64 w-full flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 12, fill: '#475569' }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#475569' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {chartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
