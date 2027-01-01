export type Role = 'admin' | 'manager' | 'employee';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  avatarUrl: string;
  jobTitle: string;
  pushEnabled: boolean;
  timezone: string;
}

export interface WorkspaceSummary {
  id: number;
  name: string;
  organizationType: string;
  description: string;
  role: Role;
  department: string;
  inviteCode?: string;
  reminderApproachingHours: number;
  dailyBackupEnabled: boolean;
  ownerUserId: number;
  joinedAt: string;
}

export interface WorkspaceMember {
  id: number;
  userId: number;
  role: Role;
  department: string;
  isActive: boolean;
  joinedAt: string;
  fullName: string;
  email: string;
  avatarUrl: string;
  jobTitle: string;
}

export interface DepartmentItem {
  id: number;
  workspaceId: number;
  name: string;
}

export interface ProjectItem {
  id: number;
  workspaceId: number;
  name: string;
  department: string;
  description: string;
}

export interface TaskAttachment {
  id: number;
  taskId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface TaskItem {
  id: number;
  workspaceId: number;
  title: string;
  description: string;
  department: string;
  project: string;
  createdByUserId: number;
  assigneeUserId: number;
  startDate: string;
  deadlineDate: string;
  status: TaskStatus;
  priority: TaskPriority;
  remarks: string;
  nextActions: string;
  isPrivate: boolean;
  isOverdue: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignee: { id: number; fullName: string; email: string; avatarUrl: string } | null;
  creator: { id: number; fullName: string; email: string; avatarUrl: string } | null;
  attachments: TaskAttachment[];
}

export interface OverviewStats {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
  dueSoon: number;
  urgent: number;
}

export interface DeptProgress {
  department: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
}

export interface EmployeeProgress {
  userId: number;
  name: string;
  department: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
}

export interface NotificationItem {
  id: number;
  workspaceId: number;
  userId: number;
  taskId: number | null;
  reminderType: string;
  title: string;
  body: string;
  isRead: boolean;
  pushSent: boolean;
  createdAt: string;
}

export interface ReminderLogItem {
  id: number;
  taskId: number;
  taskTitle: string;
  userName: string;
  userEmail: string;
  reminderType: string;
  dedupKey: string;
  pushStatus: string;
  sentAt: string;
}

export interface BackupItem {
  id: number;
  backupType: string;
  taskCount: number;
  memberCount: number;
  sizeBytes: number;
  createdAt: string;
}
