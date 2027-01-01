import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Play,
  Send,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  isPushSupported,
  subscribeCurrentDeviceToPush,
  unsubscribeCurrentDeviceFromPush,
} from '../lib/pushClient.ts';
import type { NotificationItem, ReminderLogItem, Role } from '../types.ts';

interface Props {
  workspaceId: number;
  userRole: Role;
  pushSubscriptionCount: number;
  notifications: NotificationItem[];
  reminderLogs: ReminderLogItem[];
  onRefresh: () => Promise<void>;
}

function reminderLabel(type: string): string {
  switch (type) {
    case 'half_time':
      return 'Half-Time';
    case 'approaching':
    case 'team_approaching':
      return 'Deadline Approaching';
    case 'deadline_day':
      return 'Deadline Day';
    case 'overdue':
    case 'team_overdue':
      return 'Overdue';
    case 'task_assigned':
      return 'Assigned';
    case 'task_completed':
      return 'Completed';
    default:
      return type;
  }
}

export const NotificationsView: React.FC<Props> = ({
  workspaceId,
  userRole,
  pushSubscriptionCount,
  notifications,
  reminderLogs,
  onRefresh,
}) => {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const canViewLogs = userRole === 'admin' || userRole === 'manager';
  const supported = isPushSupported();

  const handleEnablePush = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await subscribeCurrentDeviceToPush();
      setFeedback({ kind: result.ok ? 'ok' : 'err', text: result.message });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to enable push notifications.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await unsubscribeCurrentDeviceFromPush();
      setFeedback({ kind: 'ok', text: 'Push notifications disabled for this device.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to unsubscribe.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestPush = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/push/test', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Test push failed.');
      if (data.delivered > 0) {
        setFeedback({
          kind: 'ok',
          text: `Test notification delivered to ${data.delivered} device${data.delivered > 1 ? 's' : ''}.`,
        });
      } else if (data.status === 'no_subscription') {
        setFeedback({
          kind: 'err',
          text: 'No active device subscribed yet. Click Enable Push Notifications first.',
        });
      } else {
        setFeedback({
          kind: 'err',
          text: 'Push delivery could not reach your browser endpoint. Try re-enabling push.',
        });
      }
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Test push failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRunCycle = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/workspaces/${workspaceId}/reminders/run`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reminder check failed.');
      const s = data.summary;
      setFeedback({
        kind: 'ok',
        text: `Checked ${s.checkedTasks} open task${s.checkedTasks === 1 ? '' : 's'} · Triggered ${s.triggered} new alert${s.triggered === 1 ? '' : 's'} (duplicates prevented).`,
      });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Reminder check failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    await authFetch('/api/notifications/mark-read', {
      method: 'POST',
      body: JSON.stringify({ all: true }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2447]">
            Reminders & Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Background Web Push delivery for half-time, approaching, deadline-day, and daily overdue alerts.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRunCycle()}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2447] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5" />
          Check Deadlines Now
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Push setup card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F2447]">
              Browser & Device Push Notifications
            </h2>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              {supported
                ? `Receive Android, desktop, and background reminders even when WorkUpdate is closed. Active subscribed devices: ${pushSubscriptionCount}.`
                : 'Push notifications require a modern HTTPS browser with Service Worker support (Chrome, Edge, Firefox, or installed iOS 16.4+ PWA).'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Scheduler runs automatically every 5 minutes · Duplicates blocked · Reminders stop automatically when a task is completed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy || !supported}
              onClick={() => void handleEnablePush()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2447] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16325C] disabled:opacity-50 whitespace-nowrap"
            >
              <Bell className="h-4 w-4" />
              Enable Push
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTestPush()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              Send Test
            </button>
            {pushSubscriptionCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisablePush()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              >
                <BellOff className="h-3.5 w-3.5" />
                Unsubscribe
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Inbox */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#0F2447]">
            Notification Inbox
          </h2>
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F2447] hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No deadline alerts yet. Alerts appear here automatically as tasks reach halfway, approaching, deadline-day, or overdue thresholds.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <li
                key={n.id}
                className={`px-5 py-4 ${n.isRead ? 'bg-white' : 'bg-blue-50/40'}`}
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm font-semibold text-slate-900">
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {reminderLabel(n.reminderType)} ·{' '}
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Delivery Log for managers/admins */}
      {canViewLogs && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0F2447]">
              Reminder Delivery Log (Deduplication Ledger)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-2.5 pl-5 pr-3">Task</th>
                  <th className="px-3 py-2.5">Recipient</th>
                  <th className="px-3 py-2.5">Rule</th>
                  <th className="px-3 py-2.5">Key</th>
                  <th className="px-3 py-2.5">Push Status</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reminderLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900">
                      {log.taskTitle}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {log.userName || log.userEmail}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {reminderLabel(log.reminderType)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-500">
                      {log.dedupKey}
                    </td>
                    <td className="px-3 py-2.5 capitalize text-slate-600">
                      {log.pushStatus.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums text-slate-500">
                      {new Date(log.sentAt).toISOString().slice(0, 16).replace('T', ' ')}
                    </td>
                  </tr>
                ))}
                {reminderLogs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No reminder events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
