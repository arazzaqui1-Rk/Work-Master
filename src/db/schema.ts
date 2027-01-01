import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  jobTitle: text('job_title').notNull().default(''),
  pushEnabled: boolean('push_enabled').notNull().default(true),
  timezone: text('timezone').notNull().default('UTC'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  organizationType: text('organization_type').notNull().default('Corporate Office'),
  description: text('description').notNull().default(''),
  inviteCode: text('invite_code').notNull().unique(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'restrict' })
    .notNull(),
  reminderApproachingHours: integer('reminder_approaching_hours').notNull().default(24),
  dailyBackupEnabled: boolean('daily_backup_enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('employee'), // 'admin' | 'manager' | 'employee'
    department: text('department').notNull().default('General'),
    isActive: boolean('is_active').notNull().default(true),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_user_idx').on(table.workspaceId, table.userId),
  ],
);

export const departments = pgTable(
  'departments',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('departments_ws_name_idx').on(table.workspaceId, table.name),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    department: text('department').notNull().default('General'),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('projects_ws_name_idx').on(table.workspaceId, table.name),
  ],
);

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  department: text('department').notNull().default('General'),
  project: text('project').notNull().default('General'),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assigneeUserId: integer('assignee_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  startDate: timestamp('start_date').notNull(),
  deadlineDate: timestamp('deadline_date').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'in_progress' | 'completed'
  priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'urgent'
  remarks: text('remarks').notNull().default(''),
  nextActions: text('next_actions').notNull().default(''),
  isPrivate: boolean('is_private').notNull().default(false),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taskAttachments = pgTable('task_attachments', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  uploadedByUserId: integer('uploaded_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  originalName: text('original_name').notNull(),
  storedName: text('stored_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  reminderType: text('reminder_type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  pushSent: boolean('push_sent').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reminderType: text('reminder_type').notNull(),
    dedupKey: text('dedup_key').notNull(),
    pushStatus: text('push_status').notNull().default('in_app_only'),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('notification_logs_dedup_idx').on(
      table.taskId,
      table.userId,
      table.reminderType,
      table.dedupKey,
    ),
  ],
);

export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const databaseBackups = pgTable('database_backups', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  backupType: text('backup_type').notNull().default('auto_daily'), // 'auto_daily' | 'manual'
  taskCount: integer('task_count').notNull().default(0),
  memberCount: integer('member_count').notNull().default(0),
  sizeBytes: integer('size_bytes').notNull().default(0),
  snapshotJson: text('snapshot_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
