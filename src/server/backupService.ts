import cron from 'node-cron';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  databaseBackups,
  departments,
  projects,
  taskAttachments,
  tasks,
  users,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';

export async function createWorkspaceBackup(
  workspaceId: number,
  backupType: 'auto_daily' | 'manual',
  createdByUserId: number | null,
) {
  const wsRows = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (wsRows.length === 0) {
    throw new Error('Workspace not found.');
  }

  const members = await db
    .select({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      department: workspaceMembers.department,
      isActive: workspaceMembers.isActive,
      joinedAt: workspaceMembers.joinedAt,
      fullName: users.fullName,
      email: users.email,
      jobTitle: users.jobTitle,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(workspaceMembers.userId, users.id))
    .where(eq(workspaceMembers.workspaceId, workspaceId));

  const deptRows = await db
    .select()
    .from(departments)
    .where(eq(departments.workspaceId, workspaceId));

  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));

  const taskRows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.workspaceId, workspaceId));

  const attachmentMeta = await db
    .select({
      id: taskAttachments.id,
      taskId: taskAttachments.taskId,
      originalName: taskAttachments.originalName,
      mimeType: taskAttachments.mimeType,
      sizeBytes: taskAttachments.sizeBytes,
      createdAt: taskAttachments.createdAt,
    })
    .from(taskAttachments)
    .where(eq(taskAttachments.workspaceId, workspaceId));

  const snapshot = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    backupType,
    workspace: {
      id: wsRows[0].id,
      name: wsRows[0].name,
      organizationType: wsRows[0].organizationType,
      description: wsRows[0].description,
      reminderApproachingHours: wsRows[0].reminderApproachingHours,
      dailyBackupEnabled: wsRows[0].dailyBackupEnabled,
    },
    members,
    departments: deptRows,
    projects: projectRows,
    tasks: taskRows,
    attachmentsMetadata: attachmentMeta,
  };

  const snapshotJson = JSON.stringify(snapshot);
  const sizeBytes = Buffer.byteLength(snapshotJson, 'utf8');

  const inserted = await db
    .insert(databaseBackups)
    .values({
      workspaceId,
      createdByUserId,
      backupType,
      taskCount: taskRows.length,
      memberCount: members.length,
      sizeBytes,
      snapshotJson,
    })
    .returning({
      id: databaseBackups.id,
      workspaceId: databaseBackups.workspaceId,
      backupType: databaseBackups.backupType,
      taskCount: databaseBackups.taskCount,
      memberCount: databaseBackups.memberCount,
      sizeBytes: databaseBackups.sizeBytes,
      createdAt: databaseBackups.createdAt,
    });

  // Retain latest 30 backups per workspace
  const existing = await db
    .select({ id: databaseBackups.id })
    .from(databaseBackups)
    .where(eq(databaseBackups.workspaceId, workspaceId))
    .orderBy(desc(databaseBackups.createdAt));

  if (existing.length > 30) {
    const staleIds = existing.slice(30).map((r) => r.id);
    await db
      .delete(databaseBackups)
      .where(inArray(databaseBackups.id, staleIds));
  }

  return inserted[0];
}

let backupCronStarted = false;

export function startBackupScheduler(): void {
  if (backupCronStarted) return;
  backupCronStarted = true;

  // Daily automatic backup at 02:00 UTC
  cron.schedule('0 2 * * *', async () => {
    try {
      const wsList = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.dailyBackupEnabled, true));

      for (const ws of wsList) {
        try {
          await createWorkspaceBackup(ws.id, 'auto_daily', null);
        } catch (err) {
          console.error(`Auto backup failed for workspace ${ws.id}:`, err);
        }
      }
    } catch (error) {
      console.error('Daily backup job error:', error);
    }
  });
}
