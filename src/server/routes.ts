import crypto from 'crypto';
import type { Express, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lte,
  or,
} from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  databaseBackups,
  departments,
  notificationLogs,
  notifications,
  projects,
  pushSubscriptions,
  taskAttachments,
  tasks,
  users,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  createNotificationAndPush,
  getVapidKeys,
  sendWebPushToUser,
} from './pushService.ts';
import { runDeadlineReminderCycle } from './reminderScheduler.ts';
import { createWorkspaceBackup } from './backupService.ts';

type Role = 'admin' | 'manager' | 'employee';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: images, PDF, Word, Excel, CSV, TXT.'));
    }
  },
});

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'attachment';
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function parseDateValue(raw: string): Date | null {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function getActiveMembership(userId: number, workspaceId: number) {
  const rows = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.isActive, true),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

function handleError(res: Response, error: unknown, fallback = 'Request failed.'): void {
  console.error(fallback, error);
  if (error instanceof multer.MulterError) {
    res.status(400).json({ error: error.message });
    return;
  }
  const msg = error instanceof Error ? error.message : fallback;
  const isValidation = msg.includes('Unsupported file type');
  res.status(isValidation ? 400 : 500).json({
    error: isValidation ? msg : fallback,
  });
}

// Validation schemas
const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  jobTitle: z.string().trim().max(120).optional(),
  pushEnabled: z.boolean().optional(),
  timezone: z.string().trim().max(64).optional(),
});

const workspaceCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  organizationType: z.string().trim().min(2).max(60).default('Corporate Office'),
  description: z.string().trim().max(400).optional().default(''),
  defaultDepartment: z.string().trim().max(80).optional().default('Operations'),
});

const workspaceUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  organizationType: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(400).optional(),
  reminderApproachingHours: z.number().int().min(1).max(168).optional(),
  dailyBackupEnabled: z.boolean().optional(),
  regenerateInviteCode: z.boolean().optional(),
});

const joinWorkspaceSchema = z.object({
  inviteCode: z.string().trim().min(4).max(20),
  department: z.string().trim().max(80).optional().default('General'),
});

const taskCreateSchema = z.object({
  workspaceId: z.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).optional().default(''),
  department: z.string().trim().min(1).max(80).default('General'),
  project: z.string().trim().min(1).max(100).default('General'),
  assigneeUserId: z.number().int().positive().optional(),
  startDate: z.string().min(1),
  deadlineDate: z.string().min(1),
  status: z.enum(['pending', 'in_progress', 'completed']).optional().default('pending'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  remarks: z.string().trim().max(3000).optional().default(''),
  nextActions: z.string().trim().max(3000).optional().default(''),
  isPrivate: z.boolean().optional().default(false),
});

const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  department: z.string().trim().min(1).max(80).optional(),
  project: z.string().trim().min(1).max(100).optional(),
  assigneeUserId: z.number().int().positive().optional(),
  startDate: z.string().min(1).optional(),
  deadlineDate: z.string().min(1).optional(),
  status: z.enum(['pending', 'in_progress', 'completed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  remarks: z.string().trim().max(3000).optional(),
  nextActions: z.string().trim().max(3000).optional(),
  isPrivate: z.boolean().optional(),
});

const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(8).max(200),
  }),
});

export function registerApiRoutes(app: Express): void {
  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ── Profile & Workspaces ───────────────────────────────────────
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const memberRows = await db
        .select({
          workspaceId: workspaceMembers.workspaceId,
          role: workspaceMembers.role,
          department: workspaceMembers.department,
          isActive: workspaceMembers.isActive,
          joinedAt: workspaceMembers.joinedAt,
          name: workspaces.name,
          organizationType: workspaces.organizationType,
          description: workspaces.description,
          inviteCode: workspaces.inviteCode,
          reminderApproachingHours: workspaces.reminderApproachingHours,
          dailyBackupEnabled: workspaces.dailyBackupEnabled,
          ownerUserId: workspaces.ownerUserId,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
        .where(
          and(
            eq(workspaceMembers.userId, user.id),
            eq(workspaceMembers.isActive, true),
          ),
        );

      const subCountRows = await db
        .select({ id: pushSubscriptions.id })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, user.id));

      res.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          jobTitle: user.jobTitle,
          pushEnabled: user.pushEnabled,
          timezone: user.timezone,
        },
        pushSubscriptionCount: subCountRows.length,
        workspaces: memberRows.map((w) => ({
          id: w.workspaceId,
          name: w.name,
          organizationType: w.organizationType,
          description: w.description,
          role: w.role as Role,
          department: w.department,
          inviteCode: w.role === 'admin' || w.role === 'manager' ? w.inviteCode : undefined,
          reminderApproachingHours: w.reminderApproachingHours,
          dailyBackupEnabled: w.dailyBackupEnabled,
          ownerUserId: w.ownerUserId,
          joinedAt: w.joinedAt,
        })),
      });
    } catch (error) {
      handleError(res, error, 'Failed to load profile.');
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = profileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
        return;
      }

      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.fullName !== undefined) updates['fullName'] = parsed.data.fullName;
      if (parsed.data.jobTitle !== undefined) updates['jobTitle'] = parsed.data.jobTitle;
      if (parsed.data.pushEnabled !== undefined) updates['pushEnabled'] = parsed.data.pushEnabled;
      if (parsed.data.timezone !== undefined) updates['timezone'] = parsed.data.timezone;

      const updated = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, req.dbUser!.id))
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          avatarUrl: users.avatarUrl,
          jobTitle: users.jobTitle,
          pushEnabled: users.pushEnabled,
          timezone: users.timezone,
        });

      res.json({ user: updated[0] });
    } catch (error) {
      handleError(res, error, 'Failed to update profile.');
    }
  });

  app.post('/api/workspaces', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = workspaceCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid workspace details.' });
        return;
      }

      const { name, organizationType, description, defaultDepartment } = parsed.data;
      const userId = req.dbUser!.id;
      const inviteCode = generateInviteCode();

      const created = await db
        .insert(workspaces)
        .values({
          name,
          organizationType,
          description,
          inviteCode,
          ownerUserId: userId,
          reminderApproachingHours: 24,
          dailyBackupEnabled: true,
        })
        .returning();

      const workspace = created[0];

      await db.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId,
        role: 'admin',
        department: defaultDepartment || 'Management',
        isActive: true,
      });

      const starterDepts = ['Management', 'Operations', 'Finance', 'Human Resources'];
      if (defaultDepartment && !starterDepts.includes(defaultDepartment)) {
        starterDepts.unshift(defaultDepartment);
      }
      for (const dept of starterDepts) {
        await db
          .insert(departments)
          .values({ workspaceId: workspace.id, name: dept })
          .onConflictDoNothing();
      }

      await db
        .insert(projects)
        .values({
          workspaceId: workspace.id,
          name: 'Daily Operations',
          department: defaultDepartment || 'Operations',
          description: 'Recurring daily work updates and priority deliverables.',
        })
        .onConflictDoNothing();

      res.status(201).json({
        workspace: {
          ...workspace,
          role: 'admin',
          department: defaultDepartment || 'Management',
        },
      });
    } catch (error) {
      handleError(res, error, 'Failed to create workspace.');
    }
  });

  app.post('/api/workspaces/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = joinWorkspaceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid invite code.' });
        return;
      }

      const code = parsed.data.inviteCode.toUpperCase();
      const wsRows = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.inviteCode, code))
        .limit(1);

      if (wsRows.length === 0) {
        res.status(404).json({ error: 'Invite code not found. Check with your workspace admin.' });
        return;
      }

      const ws = wsRows[0];
      await db
        .insert(workspaceMembers)
        .values({
          workspaceId: ws.id,
          userId: req.dbUser!.id,
          role: 'employee',
          department: parsed.data.department || 'General',
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.userId],
          set: { isActive: true },
        });

      await db
        .insert(departments)
        .values({ workspaceId: ws.id, name: parsed.data.department || 'General' })
        .onConflictDoNothing();

      res.json({ workspaceId: ws.id, name: ws.name });
    } catch (error) {
      handleError(res, error, 'Failed to join workspace.');
    }
  });

  app.patch('/api/workspaces/:workspaceId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }

      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only workspace admins can update workspace settings.' });
        return;
      }

      const parsed = workspaceUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
        return;
      }

      const updates: Record<string, unknown> = {};
      if (parsed.data.name !== undefined) updates['name'] = parsed.data.name;
      if (parsed.data.organizationType !== undefined)
        updates['organizationType'] = parsed.data.organizationType;
      if (parsed.data.description !== undefined) updates['description'] = parsed.data.description;
      if (parsed.data.reminderApproachingHours !== undefined)
        updates['reminderApproachingHours'] = parsed.data.reminderApproachingHours;
      if (parsed.data.dailyBackupEnabled !== undefined)
        updates['dailyBackupEnabled'] = parsed.data.dailyBackupEnabled;
      if (parsed.data.regenerateInviteCode) updates['inviteCode'] = generateInviteCode();

      const updated = await db
        .update(workspaces)
        .set(updates)
        .where(eq(workspaces.id, workspaceId))
        .returning();

      res.json({ workspace: updated[0] });
    } catch (error) {
      handleError(res, error, 'Failed to update workspace.');
    }
  });

  // ── Members, Departments, Projects ─────────────────────────────
  app.get('/api/workspaces/:workspaceId/meta', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }

      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied to this workspace.' });
        return;
      }

      const [memberRows, deptRows, projectRows] = await Promise.all([
        db
          .select({
            id: workspaceMembers.id,
            userId: workspaceMembers.userId,
            role: workspaceMembers.role,
            department: workspaceMembers.department,
            isActive: workspaceMembers.isActive,
            joinedAt: workspaceMembers.joinedAt,
            fullName: users.fullName,
            email: users.email,
            avatarUrl: users.avatarUrl,
            jobTitle: users.jobTitle,
          })
          .from(workspaceMembers)
          .innerJoin(users, eq(workspaceMembers.userId, users.id))
          .where(eq(workspaceMembers.workspaceId, workspaceId)),
        db
          .select()
          .from(departments)
          .where(eq(departments.workspaceId, workspaceId)),
        db
          .select()
          .from(projects)
          .where(eq(projects.workspaceId, workspaceId)),
      ]);

      res.json({
        role: membership.role,
        members: memberRows,
        departments: deptRows,
        projects: projectRows,
      });
    } catch (error) {
      handleError(res, error, 'Failed to load workspace metadata.');
    }
  });

  app.post('/api/workspaces/:workspaceId/departments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership || membership.role === 'employee') {
        res.status(403).json({ error: 'Only admins and managers can add departments.' });
        return;
      }
      const schema = z.object({ name: z.string().trim().min(2).max(80) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid department name.' });
        return;
      }
      const inserted = await db
        .insert(departments)
        .values({ workspaceId, name: parsed.data.name })
        .onConflictDoNothing()
        .returning();
      res.status(201).json({ department: inserted[0] ?? { name: parsed.data.name, workspaceId } });
    } catch (error) {
      handleError(res, error, 'Failed to create department.');
    }
  });

  app.post('/api/workspaces/:workspaceId/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const schema = z.object({
        name: z.string().trim().min(2).max(100),
        department: z.string().trim().max(80).optional().default('General'),
        description: z.string().trim().max(300).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid project name.' });
        return;
      }
      const inserted = await db
        .insert(projects)
        .values({
          workspaceId,
          name: parsed.data.name,
          department: parsed.data.department,
          description: parsed.data.description,
        })
        .onConflictDoNothing()
        .returning();
      res.status(201).json({ project: inserted[0] ?? { name: parsed.data.name, workspaceId } });
    } catch (error) {
      handleError(res, error, 'Failed to create project.');
    }
  });

  app.patch(
    '/api/workspaces/:workspaceId/members/:memberId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const workspaceId = parsePositiveInt(req.params.workspaceId);
        const memberId = parsePositiveInt(req.params.memberId);
        if (!workspaceId || !memberId) {
          res.status(400).json({ error: 'Invalid IDs.' });
          return;
        }
        const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
        if (!membership || membership.role !== 'admin') {
          res.status(403).json({ error: 'Only workspace admins can manage team members.' });
          return;
        }
        const schema = z.object({
          role: z.enum(['admin', 'manager', 'employee']).optional(),
          department: z.string().trim().min(1).max(80).optional(),
          isActive: z.boolean().optional(),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid member update.' });
          return;
        }

        const targetRows = await db
          .select()
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.id, memberId),
              eq(workspaceMembers.workspaceId, workspaceId),
            ),
          )
          .limit(1);

        if (targetRows.length === 0) {
          res.status(404).json({ error: 'Member not found.' });
          return;
        }

        const wsRows = await db
          .select({ ownerUserId: workspaces.ownerUserId })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .limit(1);

        if (
          wsRows[0]?.ownerUserId === targetRows[0].userId &&
          (parsed.data.role && parsed.data.role !== 'admin' || parsed.data.isActive === false)
        ) {
          res.status(400).json({ error: 'Workspace owner must remain an active admin.' });
          return;
        }

        const updates: Record<string, unknown> = {};
        if (parsed.data.role !== undefined) updates['role'] = parsed.data.role;
        if (parsed.data.department !== undefined) updates['department'] = parsed.data.department;
        if (parsed.data.isActive !== undefined) updates['isActive'] = parsed.data.isActive;

        const updated = await db
          .update(workspaceMembers)
          .set(updates)
          .where(
            and(
              eq(workspaceMembers.id, memberId),
              eq(workspaceMembers.workspaceId, workspaceId),
            ),
          )
          .returning();

        res.json({ member: updated[0] });
      } catch (error) {
        handleError(res, error, 'Failed to update member.');
      }
    },
  );

  // ── Tasks ──────────────────────────────────────────────────────
  app.get('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.query['workspaceId'] as string | undefined);
      if (!workspaceId) {
        res.status(400).json({ error: 'workspaceId is required.' });
        return;
      }

      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied to this workspace.' });
        return;
      }

      const scope = (req.query['scope'] as string | undefined) || 'mine';
      const userId = req.dbUser!.id;
      const canViewTeam = membership.role === 'admin' || membership.role === 'manager';

      const conditions = [eq(tasks.workspaceId, workspaceId)];

      if (scope === 'team' && canViewTeam) {
        // Strict privacy: managers/admins never see someone else's private record
        conditions.push(
          or(
            eq(tasks.isPrivate, false),
            eq(tasks.createdByUserId, userId),
            eq(tasks.assigneeUserId, userId),
          )!,
        );
      } else {
        // Private/personal view: only tasks created by or assigned to the user
        conditions.push(
          or(eq(tasks.createdByUserId, userId), eq(tasks.assigneeUserId, userId))!,
        );
      }

      const status = req.query['status'] as string | undefined;
      if (status && ['pending', 'in_progress', 'completed'].includes(status)) {
        conditions.push(eq(tasks.status, status));
      }

      const priority = req.query['priority'] as string | undefined;
      if (priority && ['low', 'medium', 'high', 'urgent'].includes(priority)) {
        conditions.push(eq(tasks.priority, priority));
      }

      const department = req.query['department'] as string | undefined;
      if (department && department !== 'all') {
        conditions.push(eq(tasks.department, department));
      }

      const fromStr = req.query['from'] as string | undefined;
      if (fromStr) {
        const d = parseDateValue(fromStr);
        if (d) conditions.push(gte(tasks.deadlineDate, d));
      }
      const toStr = req.query['to'] as string | undefined;
      if (toStr) {
        const d = parseDateValue(toStr);
        if (d) conditions.push(lte(tasks.deadlineDate, d));
      }

      const rawTasks = await db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.updatedAt));

      const taskIds = rawTasks.map((t) => t.id);
      const userIds = [
        ...new Set(rawTasks.flatMap((t) => [t.assigneeUserId, t.createdByUserId])),
      ];

      const [userRows, attachRows] = await Promise.all([
        userIds.length > 0
          ? db
              .select({
                id: users.id,
                fullName: users.fullName,
                email: users.email,
                avatarUrl: users.avatarUrl,
              })
              .from(users)
              .where(inArray(users.id, userIds))
          : Promise.resolve([]),
        taskIds.length > 0
          ? db
              .select({
                id: taskAttachments.id,
                taskId: taskAttachments.taskId,
                originalName: taskAttachments.originalName,
                mimeType: taskAttachments.mimeType,
                sizeBytes: taskAttachments.sizeBytes,
                createdAt: taskAttachments.createdAt,
              })
              .from(taskAttachments)
              .where(inArray(taskAttachments.taskId, taskIds))
          : Promise.resolve([]),
      ]);

      const userMap = new Map(userRows.map((u) => [u.id, u]));
      const attachMap = new Map<number, typeof attachRows>();
      for (const a of attachRows) {
        const list = attachMap.get(a.taskId) ?? [];
        list.push(a);
        attachMap.set(a.taskId, list);
      }

      const search = ((req.query['search'] as string | undefined) || '').trim().toLowerCase();
      const overdueOnly = req.query['overdueOnly'] === 'true';
      const nowMs = Date.now();

      const enriched = rawTasks
        .map((t) => {
          const isOverdue =
            t.status !== 'completed' && new Date(t.deadlineDate).getTime() < nowMs;
          return {
            ...t,
            isOverdue,
            assignee: userMap.get(t.assigneeUserId) ?? null,
            creator: userMap.get(t.createdByUserId) ?? null,
            attachments: attachMap.get(t.id) ?? [],
          };
        })
        .filter((t) => {
          if (overdueOnly && !t.isOverdue) return false;
          if (!search) return true;
          return (
            t.title.toLowerCase().includes(search) ||
            t.description.toLowerCase().includes(search) ||
            t.project.toLowerCase().includes(search) ||
            t.department.toLowerCase().includes(search) ||
            (t.assignee?.fullName.toLowerCase().includes(search) ?? false)
          );
        });

      res.json({ tasks: enriched });
    } catch (error) {
      handleError(res, error, 'Failed to fetch tasks.');
    }
  });

  app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = taskCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task data.' });
        return;
      }

      const data = parsed.data;
      const membership = await getActiveMembership(req.dbUser!.id, data.workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied to this workspace.' });
        return;
      }

      const startDate = parseDateValue(data.startDate);
      const deadlineDate = parseDateValue(data.deadlineDate);
      if (!startDate || !deadlineDate) {
        res.status(400).json({ error: 'Valid start date and deadline date are required.' });
        return;
      }
      if (deadlineDate.getTime() < startDate.getTime()) {
        res.status(400).json({ error: 'Deadline date must be on or after start date.' });
        return;
      }

      let assigneeUserId = data.assigneeUserId ?? req.dbUser!.id;
      if (assigneeUserId !== req.dbUser!.id) {
        if (membership.role === 'employee') {
          res.status(403).json({ error: 'Only admins and managers can assign tasks to others.' });
          return;
        }
        const assigneeMembership = await getActiveMembership(assigneeUserId, data.workspaceId);
        if (!assigneeMembership) {
          res.status(400).json({ error: 'Selected assignee is not an active workspace member.' });
          return;
        }
      }

      // Ensure department & project catalog stay synced
      await db
        .insert(departments)
        .values({ workspaceId: data.workspaceId, name: data.department })
        .onConflictDoNothing();
      await db
        .insert(projects)
        .values({
          workspaceId: data.workspaceId,
          name: data.project,
          department: data.department,
        })
        .onConflictDoNothing();

      const inserted = await db
        .insert(tasks)
        .values({
          workspaceId: data.workspaceId,
          title: data.title,
          description: data.description,
          department: data.department,
          project: data.project,
          createdByUserId: req.dbUser!.id,
          assigneeUserId,
          startDate,
          deadlineDate,
          status: data.status,
          priority: data.priority,
          remarks: data.remarks,
          nextActions: data.nextActions,
          isPrivate: data.isPrivate,
          completedAt: data.status === 'completed' ? new Date() : null,
        })
        .returning();

      const task = inserted[0];

      // Notify assignee when assigned by someone else
      if (assigneeUserId !== req.dbUser!.id && task.status !== 'completed') {
        void createNotificationAndPush({
          workspaceId: task.workspaceId,
          userId: assigneeUserId,
          taskId: task.id,
          reminderType: 'task_assigned',
          title: `New Task Assigned: ${task.title}`,
          body: `${req.dbUser!.fullName || req.dbUser!.email} assigned this ${task.priority} priority task. Deadline: ${task.deadlineDate.toISOString().slice(0, 10)}.`,
          tag: `wu-assign-${task.id}`,
        });
      }

      res.status(201).json({ task });
    } catch (error) {
      handleError(res, error, 'Failed to create task.');
    }
  });

  app.patch('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const taskId = parsePositiveInt(req.params.taskId);
      if (!taskId) {
        res.status(400).json({ error: 'Invalid task ID.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (existingRows.length === 0) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      const existing = existingRows[0];

      const membership = await getActiveMembership(req.dbUser!.id, existing.workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const isOwnerOrAssignee =
        existing.createdByUserId === req.dbUser!.id ||
        existing.assigneeUserId === req.dbUser!.id;
      const isManagerOrAdmin = membership.role === 'admin' || membership.role === 'manager';

      if (existing.isPrivate && !isOwnerOrAssignee) {
        res.status(403).json({ error: 'This is a private task.' });
        return;
      }
      if (!isOwnerOrAssignee && !isManagerOrAdmin) {
        res.status(403).json({ error: 'You do not have permission to edit this task.' });
        return;
      }

      const parsed = taskUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
        return;
      }

      const data = parsed.data;
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (data.title !== undefined) updates['title'] = data.title;
      if (data.description !== undefined) updates['description'] = data.description;
      if (data.department !== undefined) updates['department'] = data.department;
      if (data.project !== undefined) updates['project'] = data.project;
      if (data.priority !== undefined) updates['priority'] = data.priority;
      if (data.remarks !== undefined) updates['remarks'] = data.remarks;
      if (data.nextActions !== undefined) updates['nextActions'] = data.nextActions;
      if (data.isPrivate !== undefined && isOwnerOrAssignee) {
        updates['isPrivate'] = data.isPrivate;
      }

      if (data.assigneeUserId !== undefined && data.assigneeUserId !== existing.assigneeUserId) {
        if (!isManagerOrAdmin) {
          res.status(403).json({ error: 'Only admins and managers can reassign tasks.' });
          return;
        }
        const assigneeMember = await getActiveMembership(
          data.assigneeUserId,
          existing.workspaceId,
        );
        if (!assigneeMember) {
          res.status(400).json({ error: 'Assignee is not an active workspace member.' });
          return;
        }
        updates['assigneeUserId'] = data.assigneeUserId;
      }

      const nextStart = data.startDate ? parseDateValue(data.startDate) : existing.startDate;
      const nextDeadline = data.deadlineDate
        ? parseDateValue(data.deadlineDate)
        : existing.deadlineDate;
      if (!nextStart || !nextDeadline) {
        res.status(400).json({ error: 'Invalid date value.' });
        return;
      }
      if (nextDeadline.getTime() < nextStart.getTime()) {
        res.status(400).json({ error: 'Deadline must be on or after start date.' });
        return;
      }
      if (data.startDate) updates['startDate'] = nextStart;
      if (data.deadlineDate) updates['deadlineDate'] = nextDeadline;

      if (data.status !== undefined) {
        updates['status'] = data.status;
        if (data.status === 'completed') {
          updates['completedAt'] = existing.completedAt ?? new Date();
        } else {
          updates['completedAt'] = null;
        }
      }

      const updatedRows = await db
        .update(tasks)
        .set(updates)
        .where(eq(tasks.id, taskId))
        .returning();

      const updated = updatedRows[0];

      // Notify creator if assignee completes task
      if (
        existing.status !== 'completed' &&
        updated.status === 'completed' &&
        updated.createdByUserId !== req.dbUser!.id
      ) {
        void createNotificationAndPush({
          workspaceId: updated.workspaceId,
          userId: updated.createdByUserId,
          taskId: updated.id,
          reminderType: 'task_completed',
          title: `Task Completed: ${updated.title}`,
          body: `${req.dbUser!.fullName || req.dbUser!.email} marked this task completed. Reminders have been stopped.`,
          tag: `wu-done-${updated.id}`,
        });
      }

      res.json({ task: updated });
    } catch (error) {
      handleError(res, error, 'Failed to update task.');
    }
  });

  app.delete('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const taskId = parsePositiveInt(req.params.taskId);
      if (!taskId) {
        res.status(400).json({ error: 'Invalid task ID.' });
        return;
      }
      const existingRows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);
      if (existingRows.length === 0) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      const existing = existingRows[0];
      const membership = await getActiveMembership(req.dbUser!.id, existing.workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const canDelete =
        existing.createdByUserId === req.dbUser!.id ||
        (!existing.isPrivate && (membership.role === 'admin' || membership.role === 'manager'));
      if (!canDelete) {
        res.status(403).json({ error: 'You do not have permission to delete this task.' });
        return;
      }

      await db.delete(tasks).where(eq(tasks.id, taskId));
      res.json({ deleted: true, id: taskId });
    } catch (error) {
      handleError(res, error, 'Failed to delete task.');
    }
  });

  // ── Task Attachments ───────────────────────────────────────────
  app.post(
    '/api/tasks/:taskId/attachments',
    requireAuth,
    upload.single('file'),
    async (req: AuthRequest, res) => {
      try {
        const taskId = parsePositiveInt(req.params.taskId);
        if (!taskId) {
          res.status(400).json({ error: 'Invalid task ID.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Please select a file to attach.' });
          return;
        }

        const taskRows = await db
          .select()
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);
        if (taskRows.length === 0) {
          res.status(404).json({ error: 'Task not found.' });
          return;
        }
        const task = taskRows[0];
        const membership = await getActiveMembership(req.dbUser!.id, task.workspaceId);
        if (!membership) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const isOwnerOrAssignee =
          task.createdByUserId === req.dbUser!.id || task.assigneeUserId === req.dbUser!.id;
        if (task.isPrivate && !isOwnerOrAssignee) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        if (!isOwnerOrAssignee && membership.role === 'employee') {
          res.status(403).json({ error: 'You cannot attach files to this task.' });
          return;
        }

        const safeOriginal = sanitizeFilename(req.file.originalname);
        const storedName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeOriginal}`;
        const contentBase64 = req.file.buffer.toString('base64');

        const inserted = await db
          .insert(taskAttachments)
          .values({
            taskId: task.id,
            workspaceId: task.workspaceId,
            uploadedByUserId: req.dbUser!.id,
            originalName: safeOriginal,
            storedName,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
            contentBase64,
          })
          .returning({
            id: taskAttachments.id,
            taskId: taskAttachments.taskId,
            originalName: taskAttachments.originalName,
            mimeType: taskAttachments.mimeType,
            sizeBytes: taskAttachments.sizeBytes,
            createdAt: taskAttachments.createdAt,
          });

        res.status(201).json({ attachment: inserted[0] });
      } catch (error) {
        handleError(res, error, 'Failed to upload attachment.');
      }
    },
  );

  app.get('/api/attachments/:attachmentId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const attachmentId = parsePositiveInt(req.params.attachmentId);
      if (!attachmentId) {
        res.status(400).json({ error: 'Invalid attachment ID.' });
        return;
      }

      const rows = await db
        .select()
        .from(taskAttachments)
        .where(eq(taskAttachments.id, attachmentId))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }
      const att = rows[0];
      const membership = await getActiveMembership(req.dbUser!.id, att.workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const taskRows = await db
        .select({
          isPrivate: tasks.isPrivate,
          createdByUserId: tasks.createdByUserId,
          assigneeUserId: tasks.assigneeUserId,
        })
        .from(tasks)
        .where(eq(tasks.id, att.taskId))
        .limit(1);
      const task = taskRows[0];
      if (
        task?.isPrivate &&
        task.createdByUserId !== req.dbUser!.id &&
        task.assigneeUserId !== req.dbUser!.id
      ) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const buffer = Buffer.from(att.contentBase64, 'base64');
      const isInlineImage =
        req.query['inline'] === '1' && att.mimeType.startsWith('image/');
      res.setHeader('Content-Type', att.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${isInlineImage ? 'inline' : 'attachment'}; filename="${sanitizeFilename(att.originalName)}"`,
      );
      res.send(buffer);
    } catch (error) {
      handleError(res, error, 'Failed to download attachment.');
    }
  });

  app.delete('/api/attachments/:attachmentId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const attachmentId = parsePositiveInt(req.params.attachmentId);
      if (!attachmentId) {
        res.status(400).json({ error: 'Invalid attachment ID.' });
        return;
      }
      const rows = await db
        .select()
        .from(taskAttachments)
        .where(eq(taskAttachments.id, attachmentId))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }
      const att = rows[0];
      const membership = await getActiveMembership(req.dbUser!.id, att.workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (att.uploadedByUserId !== req.dbUser!.id && membership.role === 'employee') {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      await db.delete(taskAttachments).where(eq(taskAttachments.id, attachmentId));
      res.json({ deleted: true });
    } catch (error) {
      handleError(res, error, 'Failed to delete attachment.');
    }
  });

  // ── Manager Dashboard Summary ──────────────────────────────────
  app.get('/api/workspaces/:workspaceId/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const isManager = membership.role === 'admin' || membership.role === 'manager';
      const userId = req.dbUser!.id;

      const wsTasks = await db
        .select()
        .from(tasks)
        .where(
          isManager
            ? and(
                eq(tasks.workspaceId, workspaceId),
                or(
                  eq(tasks.isPrivate, false),
                  eq(tasks.createdByUserId, userId),
                  eq(tasks.assigneeUserId, userId),
                )!,
              )
            : and(
                eq(tasks.workspaceId, workspaceId),
                or(eq(tasks.createdByUserId, userId), eq(tasks.assigneeUserId, userId))!,
              ),
        );

      const memberRows = await db
        .select({
          userId: workspaceMembers.userId,
          role: workspaceMembers.role,
          department: workspaceMembers.department,
          fullName: users.fullName,
          email: users.email,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.isActive, true),
          ),
        );

      const now = Date.now();
      const soonCutoff = now + 48 * 3600 * 1000;

      const stats = {
        total: wsTasks.length,
        completed: 0,
        inProgress: 0,
        pending: 0,
        overdue: 0,
        dueSoon: 0,
        urgent: 0,
      };

      const deptAgg = new Map<
        string,
        { department: string; total: number; completed: number; inProgress: number; pending: number; overdue: number }
      >();
      const empAgg = new Map<
        number,
        { userId: number; name: string; department: string; total: number; completed: number; inProgress: number; pending: number; overdue: number }
      >();

      for (const m of memberRows) {
        if (!isManager && m.userId !== userId) continue;
        empAgg.set(m.userId, {
          userId: m.userId,
          name: m.fullName || m.email,
          department: m.department,
          total: 0,
          completed: 0,
          inProgress: 0,
          pending: 0,
          overdue: 0,
        });
      }

      for (const t of wsTasks) {
        const dl = new Date(t.deadlineDate).getTime();
        const isOverdue = t.status !== 'completed' && dl < now;
        const isDueSoon = t.status !== 'completed' && dl >= now && dl <= soonCutoff;

        if (t.status === 'completed') stats.completed += 1;
        else if (t.status === 'in_progress') stats.inProgress += 1;
        else stats.pending += 1;
        if (isOverdue) stats.overdue += 1;
        if (isDueSoon) stats.dueSoon += 1;
        if (t.priority === 'urgent' && t.status !== 'completed') stats.urgent += 1;

        const dEntry = deptAgg.get(t.department) ?? {
          department: t.department,
          total: 0,
          completed: 0,
          inProgress: 0,
          pending: 0,
          overdue: 0,
        };
        dEntry.total += 1;
        if (t.status === 'completed') dEntry.completed += 1;
        else if (t.status === 'in_progress') dEntry.inProgress += 1;
        else dEntry.pending += 1;
        if (isOverdue) dEntry.overdue += 1;
        deptAgg.set(t.department, dEntry);

        const eEntry = empAgg.get(t.assigneeUserId);
        if (eEntry) {
          eEntry.total += 1;
          if (t.status === 'completed') eEntry.completed += 1;
          else if (t.status === 'in_progress') eEntry.inProgress += 1;
          else eEntry.pending += 1;
          if (isOverdue) eEntry.overdue += 1;
        }
      }

      res.json({
        role: membership.role,
        stats,
        byDepartment: Array.from(deptAgg.values()),
        byEmployee: Array.from(empAgg.values()),
      });
    } catch (error) {
      handleError(res, error, 'Failed to load dashboard overview.');
    }
  });

  // ── Web Push & Notifications ───────────────────────────────────
  app.get('/api/push/public-key', requireAuth, async (_req, res) => {
    try {
      const keys = await getVapidKeys();
      res.json({ publicKey: keys.publicKey });
    } catch (error) {
      handleError(res, error, 'Failed to retrieve push key.');
    }
  });

  app.post('/api/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = pushSubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid push subscription payload.' });
        return;
      }

      const { endpoint, keys } = parsed.data;
      const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);

      await db
        .insert(pushSubscriptions)
        .values({
          userId: req.dbUser!.id,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          userAgent,
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId: req.dbUser!.id,
            p256dh: keys.p256dh,
            auth: keys.auth,
            userAgent,
            lastUsedAt: new Date(),
          },
        });

      await db
        .update(users)
        .set({ pushEnabled: true, updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id));

      res.json({ subscribed: true });
    } catch (error) {
      handleError(res, error, 'Failed to save push subscription.');
    }
  });

  app.post('/api/push/unsubscribe', requireAuth, async (req: AuthRequest, res) => {
    try {
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
      if (endpoint) {
        await db
          .delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.endpoint, endpoint),
              eq(pushSubscriptions.userId, req.dbUser!.id),
            ),
          );
      }
      res.json({ unsubscribed: true });
    } catch (error) {
      handleError(res, error, 'Failed to remove push subscription.');
    }
  });

  app.post('/api/push/test', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await sendWebPushToUser(req.dbUser!.id, {
        title: 'WorkUpdate Notification Active',
        body: 'Background deadline reminders are enabled on this device.',
        url: '/?view=notifications',
        tag: 'wu-test-notification',
        reminderType: 'test',
      });
      res.json(result);
    } catch (error) {
      handleError(res, error, 'Failed to send test push notification.');
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.query['workspaceId'] as string | undefined);
      const userId = req.dbUser!.id;
      const conditions = [eq(notifications.userId, userId)];
      if (workspaceId) conditions.push(eq(notifications.workspaceId, workspaceId));

      const rows = await db
        .select()
        .from(notifications)
        .where(and(...conditions))
        .orderBy(desc(notifications.createdAt))
        .limit(80);

      const unreadCount = rows.filter((n) => !n.isRead).length;
      res.json({ notifications: rows, unreadCount });
    } catch (error) {
      handleError(res, error, 'Failed to load notifications.');
    }
  });

  app.post('/api/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown): id is number => typeof id === 'number' && Number.isInteger(id))
        : [];
      const markAll = req.body?.all === true;

      if (markAll) {
        await db
          .update(notifications)
          .set({ isRead: true })
          .where(eq(notifications.userId, req.dbUser!.id));
      } else if (ids.length > 0) {
        await db
          .update(notifications)
          .set({ isRead: true })
          .where(
            and(eq(notifications.userId, req.dbUser!.id), inArray(notifications.id, ids)),
          );
      }

      res.json({ updated: true });
    } catch (error) {
      handleError(res, error, 'Failed to mark notifications as read.');
    }
  });

  app.post(
    '/api/workspaces/:workspaceId/reminders/run',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const workspaceId = parsePositiveInt(req.params.workspaceId);
        if (!workspaceId) {
          res.status(400).json({ error: 'Invalid workspace ID.' });
          return;
        }
        const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
        if (!membership) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const summary = await runDeadlineReminderCycle(workspaceId);
        res.json({ summary });
      } catch (error) {
        handleError(res, error, 'Failed to execute deadline check.');
      }
    },
  );

  app.get(
    '/api/workspaces/:workspaceId/reminders/logs',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const workspaceId = parsePositiveInt(req.params.workspaceId);
        if (!workspaceId) {
          res.status(400).json({ error: 'Invalid workspace ID.' });
          return;
        }
        const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
        if (!membership || membership.role === 'employee') {
          res.status(403).json({ error: 'Only admins and managers can view reminder history.' });
          return;
        }

        const logs = await db
          .select({
            id: notificationLogs.id,
            taskId: notificationLogs.taskId,
            taskTitle: tasks.title,
            userName: users.fullName,
            userEmail: users.email,
            reminderType: notificationLogs.reminderType,
            dedupKey: notificationLogs.dedupKey,
            pushStatus: notificationLogs.pushStatus,
            sentAt: notificationLogs.sentAt,
          })
          .from(notificationLogs)
          .innerJoin(tasks, eq(notificationLogs.taskId, tasks.id))
          .innerJoin(users, eq(notificationLogs.userId, users.id))
          .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.isPrivate, false)))
          .orderBy(desc(notificationLogs.sentAt))
          .limit(60);

        res.json({ logs });
      } catch (error) {
        handleError(res, error, 'Failed to load reminder logs.');
      }
    },
  );

  // ── Automated & Manual Backups ─────────────────────────────────
  app.get('/api/workspaces/:workspaceId/backups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only workspace admins can access backups.' });
        return;
      }

      const rows = await db
        .select({
          id: databaseBackups.id,
          backupType: databaseBackups.backupType,
          taskCount: databaseBackups.taskCount,
          memberCount: databaseBackups.memberCount,
          sizeBytes: databaseBackups.sizeBytes,
          createdAt: databaseBackups.createdAt,
        })
        .from(databaseBackups)
        .where(eq(databaseBackups.workspaceId, workspaceId))
        .orderBy(desc(databaseBackups.createdAt))
        .limit(30);

      res.json({ backups: rows });
    } catch (error) {
      handleError(res, error, 'Failed to list backups.');
    }
  });

  app.post('/api/workspaces/:workspaceId/backups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const membership = await getActiveMembership(req.dbUser!.id, workspaceId);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only workspace admins can create backups.' });
        return;
      }

      const backup = await createWorkspaceBackup(workspaceId, 'manual', req.dbUser!.id);
      res.status(201).json({ backup });
    } catch (error) {
      handleError(res, error, 'Failed to create backup.');
    }
  });

  app.get('/api/backups/:backupId/download', requireAuth, async (req: AuthRequest, res) => {
    try {
      const backupId = parsePositiveInt(req.params.backupId);
      if (!backupId) {
        res.status(400).json({ error: 'Invalid backup ID.' });
        return;
      }
      const rows = await db
        .select()
        .from(databaseBackups)
        .where(eq(databaseBackups.id, backupId))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Backup not found.' });
        return;
      }
      const backup = rows[0];
      const membership = await getActiveMembership(req.dbUser!.id, backup.workspaceId);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only workspace admins can download backups.' });
        return;
      }
      const dateStr = new Date(backup.createdAt).toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="workupdate-backup-${backup.workspaceId}-${dateStr}.json"`,
      );
      res.send(backup.snapshotJson);
    } catch (error) {
      handleError(res, error, 'Failed to download backup.');
    }
  });
}
