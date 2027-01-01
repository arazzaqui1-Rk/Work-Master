import React from 'react';
import { AlertTriangle, Plus, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DeptProgress,
  EmployeeProgress,
  OverviewStats,
  TaskItem,
} from '../types.ts';

interface Props {
  stats: OverviewStats | null;
  byDepartment: DeptProgress[];
  byEmployee: EmployeeProgress[];
  teamTasks: TaskItem[];
  onNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
}

export const ManagerDashboardView: React.FC<Props> = ({
  stats,
  byDepartment,
  byEmployee,
  teamTasks,
  onNewTask,
  onEditTask,
}) => {
  const overdueTeam = teamTasks
    .filter((t) => t.isOverdue)
    .sort((a, b) => new Date(a.deadlineDate).getTime() - new Date(b.deadlineDate).getTime());

  const s = stats ?? {
    total: 0,
    completed: 0,
    inProgress: 0,
    pending: 0,
    overdue: 0,
    dueSoon: 0,
    urgent: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
            Manager Team Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Team tasks, overdue escalations, employee progress, and department completion rates.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewTask}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F2447] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16325C] transition whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Assign Team Task
        </button>
      </div>

      {/* Team KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Team Total</div>
          <div className="mt-2 font-display text-3xl font-bold text-[#0F2447] tabular-nums">
            {s.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {s.urgent} urgent active
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Overdue Team Tasks</div>
          <div className="mt-2 font-display text-3xl font-bold text-red-700 tabular-nums">
            {s.overdue}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {s.dueSoon} due within 48h
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">In Progress</div>
          <div className="mt-2 font-display text-3xl font-bold text-blue-700 tabular-nums">
            {s.inProgress}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {s.pending} pending
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Completed</div>
          <div className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
            {s.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0}% of total
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Department stacked chart */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2447]">
            Progress by Department
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Completed, in progress, and pending team tasks across departments.
          </p>
          {byDepartment.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No department data yet.
            </div>
          ) : (
            <div className="mt-5 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byDepartment}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="department"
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
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#16A34A" maxBarSize={44} />
                  <Bar dataKey="inProgress" name="In Progress" stackId="a" fill="#2563EB" maxBarSize={44} />
                  <Bar dataKey="pending" name="Pending" stackId="a" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Overdue escalations */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Overdue Team Deadlines
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {overdueTeam.length} overdue
            </span>
          </div>
          {overdueTeam.length === 0 ? (
            <div className="flex-1 flex items-center justify-center px-5 py-12 text-center text-sm text-slate-500">
              No overdue team tasks right now.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-y-auto max-h-72">
              {overdueTeam.map((t) => (
                <li key={t.id} className="px-5 py-3 hover:bg-slate-50 transition">
                  <button
                    type="button"
                    onClick={() => onEditTask(t)}
                    className="text-left text-sm font-semibold text-slate-900 hover:text-[#0F2447] block w-full truncate"
                  >
                    {t.title}
                  </button>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {t.assignee?.fullName || t.assignee?.email || 'Unassigned'} ·{' '}
                    {t.department} · Due{' '}
                    <span className="text-red-700 font-medium">
                      {new Date(t.deadlineDate).toISOString().slice(0, 10)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Employee progress table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <Users className="h-4 w-4 text-[#0F2447]" />
          <h2 className="text-sm font-semibold text-[#0F2447]">
            Employee Progress Summary
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-5 pr-3">Employee</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3 text-right">Assigned</th>
                <th className="px-3 py-3 text-right">Completed</th>
                <th className="px-3 py-3 text-right">In Progress</th>
                <th className="px-3 py-3 text-right">Pending</th>
                <th className="px-3 py-3 text-right">Overdue</th>
                <th className="py-3 pl-3 pr-5 text-right">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {byEmployee.map((emp) => {
                const pct =
                  emp.total > 0 ? Math.round((emp.completed / emp.total) * 100) : 0;
                return (
                  <tr key={emp.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-3 font-medium text-slate-900">
                      {emp.name}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{emp.department}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-800">
                      {emp.total}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-emerald-700 font-medium">
                      {emp.completed}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-blue-700">
                      {emp.inProgress}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-amber-700">
                      {emp.pending}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        emp.overdue > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {emp.overdue}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <div className="h-1.5 w-20 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-[#0F2447] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs tabular-nums text-slate-700 w-9 text-right">
                          {pct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {byEmployee.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No active team members yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
