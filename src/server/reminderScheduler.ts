import cron from 'node-cron';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notificationLogs,
  tasks,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';
import { createNotificationAndPush } from './pushService.ts';

function toUtcDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function tryClaimLog(
  taskId: number,
  userId: number,
  reminderType: string,
  dedupKey: string,
): Promise<number | null> {
  const inserted = await db
    .insert(notificationLogs)
    .values({
      taskId,
      userId,
      reminderType,
      dedupKey,
      pushStatus: 'queued',
    })
    .onConflictDoNothing({
      target: [
        notificationLogs.taskId,
        notificationLogs.userId,
        notificationLogs.reminderType,
        notificationLogs.dedupKey,
      ],
    })
    .returning({ id: notificationLogs.id });

  return inserted.length > 0 ? inserted[0].id : null;
}

async function finalizeLog(logId: number, status: string): Promise<void> {
  await db
    .update(notificationLogs)
    .set({ pushStatus: status })
    .where(eq(notificationLogs.id, logId));
}

export interface ReminderRunSummary {
  checkedTasks: number;
  triggered: number;
  halfTime: number;
  approaching: number;
  deadlineDay: number;
  overdue: number;
  teamAlerts: number;
  executedAt: string;
}

let isRunning = false;

export async function runDeadlineReminderCycle(
  workspaceIdFilter?: number,
): Promise<ReminderRunSummary> {
  if (isRunning) {
    return {
      checkedTasks: 0,
      triggered: 0,
      halfTime: 0,
      approaching: 0,
      deadlineDay: 0,
      overdue: 0,
      teamAlerts: 0,
      executedAt: new Date().toISOString(),
    };
  }

  isRunning = true;
  const now = new Date();
  const todayKey = toUtcDayKey(now);

  const summary: ReminderRunSummary = {
    checkedTasks: 0,
    triggered: 0,
    halfTime: 0,
    approaching: 0,
    deadlineDay: 0,
    overdue: 0,
    teamAlerts: 0,
    executedAt: now.toISOString(),
  };

  try {
    const conditions = [ne(tasks.status, 'completed'), isNull(tasks.completedAt)];
    if (workspaceIdFilter) {
      conditions.push(eq(tasks.workspaceId, workspaceIdFilter));
    }

    const openTasks = await db
      .select({
        id: tasks.id,
        workspaceId: tasks.workspaceId,
        title: tasks.title,
        department: tasks.department,
        priority: tasks.priority,
        assigneeUserId: tasks.assigneeUserId,
        startDate: tasks.startDate,
        deadlineDate: tasks.deadlineDate,
        isPrivate: tasks.isPrivate,
        approachingHours: workspaces.reminderApproachingHours,
      })
      .from(tasks)
      .innerJoin(workspaces, eq(tasks.workspaceId, workspaces.id))
      .where(and(...conditions));

    summary.checkedTasks = openTasks.length;
    if (openTasks.length === 0) {
      return summary;
    }

    const workspaceIds = [...new Set(openTasks.map((t) => t.workspaceId))];
    const managerRows = await db
      .select({
        workspaceId: workspaceMembers.workspaceId,
        userId: workspaceMembers.userId,
      })
      .from(workspaceMembers)
      .where(
        and(
          inArray(workspaceMembers.workspaceId, workspaceIds),
          inArray(workspaceMembers.role, ['admin', 'manager']),
          eq(workspaceMembers.isActive, true),
        ),
      );

    const managersByWorkspace = new Map<number, number[]>();
    for (const row of managerRows) {
      const list = managersByWorkspace.get(row.workspaceId) ?? [];
      list.push(row.userId);
      managersByWorkspace.set(row.workspaceId, list);
    }

    for (const task of openTasks) {
      const nowMs = now.getTime();
      const startMs = new Date(task.startDate).getTime();
      const deadlineMs = new Date(task.deadlineDate).getTime();
      const deadlineDayKey = toUtcDayKey(new Date(task.deadlineDate));
      const approachingMs =
        deadlineMs - Math.max(1, task.approachingHours || 24) * 3600 * 1000;
      const halfTimeMs = startMs + Math.max(0, deadlineMs - startMs) / 2;

      const dispatchReminder = async (
        userId: number,
        reminderType: string,
        dedupKey: string,
        title: string,
        body: string,
      ): Promise<boolean> => {
        const logId = await tryClaimLog(task.id, userId, reminderType, dedupKey);
        if (!logId) return false;

        const status = await createNotificationAndPush({
          workspaceId: task.workspaceId,
          userId,
          taskId: task.id,
          reminderType,
          title,
          body,
          tag: `wu-${task.id}-${reminderType}-${dedupKey}`,
        });
        await finalizeLog(logId, status);
        summary.triggered += 1;
        return true;
      };

      // 1. Overdue: fires daily until completed
      if (nowMs > deadlineMs) {
        const daysOverdue = Math.max(
          1,
          Math.floor((nowMs - deadlineMs) / (1000 * 60 * 60 * 24)),
        );
        const sent = await dispatchReminder(
          task.assigneeUserId,
          'overdue',
          `overdue:${todayKey}`,
          `Overdue Task: ${task.title}`,
          `This task passed its deadline (${formatShortDate(task.deadlineDate)}) by ${daysOverdue} day${daysOverdue > 1 ? 's' : ''}. Mark it completed to stop daily reminders.`,
        );
        if (sent) summary.overdue += 1;

        if (!task.isPrivate) {
          const managers = managersByWorkspace.get(task.workspaceId) ?? [];
          for (const managerId of managers) {
            if (managerId === task.assigneeUserId) continue;
            const sentTeam = await dispatchReminder(
              managerId,
              'team_overdue',
              `overdue:${todayKey}`,
              `Team Overdue: ${task.title}`,
              `${task.department} task missed its ${formatShortDate(task.deadlineDate)} deadline (${daysOverdue}d overdue).`,
            );
            if (sentTeam) summary.teamAlerts += 1;
          }
        }
        continue;
      }

      // 2. Deadline Day
      if (todayKey === deadlineDayKey) {
        const sent = await dispatchReminder(
          task.assigneeUserId,
          'deadline_day',
          `deadline_day:${deadlineDayKey}`,
          `Due Today: ${task.title}`,
          `Deadline is today (${formatShortDate(task.deadlineDate)}). Please finalize and submit your update.`,
        );
        if (sent) summary.deadlineDay += 1;
      }

      // 3. Deadline Approaching
      if (nowMs >= approachingMs && nowMs < deadlineMs && todayKey !== deadlineDayKey) {
        const hoursLeft = Math.max(1, Math.round((deadlineMs - nowMs) / (1000 * 60 * 60)));
        const sent = await dispatchReminder(
          task.assigneeUserId,
          'approaching',
          'approaching',
          `Deadline Approaching: ${task.title}`,
          `Due in about ${hoursLeft} hour${hoursLeft > 1 ? 's' : ''} (${formatShortDate(task.deadlineDate)}).`,
        );
        if (sent) summary.approaching += 1;

        if (!task.isPrivate) {
          const managers = managersByWorkspace.get(task.workspaceId) ?? [];
          for (const managerId of managers) {
            if (managerId === task.assigneeUserId) continue;
            const sentTeam = await dispatchReminder(
              managerId,
              'team_approaching',
              'approaching',
              `Team Deadline Soon: ${task.title}`,
              `${task.department} task is due in ~${hoursLeft} hours (${formatShortDate(task.deadlineDate)}).`,
            );
            if (sentTeam) summary.teamAlerts += 1;
          }
        }
      }

      // 4. Half-Time Reminder (when task duration is at least 1 hour)
      if (deadlineMs - startMs >= 60 * 60 * 1000 && nowMs >= halfTimeMs && nowMs < deadlineMs) {
        const sent = await dispatchReminder(
          task.assigneeUserId,
          'half_time',
          'half_time',
          `Halfway Checkpoint: ${task.title}`,
          `You have reached the midpoint between start (${formatShortDate(task.startDate)}) and deadline (${formatShortDate(task.deadlineDate)}). Update progress or remarks.`,
        );
        if (sent) summary.halfTime += 1;
      }
    }

    return summary;
  } catch (error) {
    console.error('Reminder scheduler error:', error);
    return summary;
  } finally {
    isRunning = false;
  }
}

let schedulerStarted = false;

export function startReminderScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Check every 5 minutes for due reminders (no tight loops, zero startup DB probe)
  cron.schedule('*/5 * * * *', () => {
    void runDeadlineReminderCycle();
  });
}
