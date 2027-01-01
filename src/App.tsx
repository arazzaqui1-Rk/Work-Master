import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  CheckSquare,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { useOnlineStatus } from './lib/pushClient.ts';
import { AuthView } from './components/AuthView.tsx';
import { WorkspaceOnboarding } from './components/WorkspaceOnboarding.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { ManagerDashboardView } from './components/ManagerDashboardView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { WorkspaceSettingsView } from './components/WorkspaceSettingsView.tsx';
import { TaskModal } from './components/TaskModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import type {
  BackupItem,
  DepartmentItem,
  DeptProgress,
  EmployeeProgress,
  NotificationItem,
  OverviewStats,
  ProjectItem,
  ReminderLogItem,
  TaskItem,
  UserProfile,
  WorkspaceMember,
  WorkspaceSummary,
} from './types.ts';

type ViewId = 'dashboard' | 'tasks' | 'team' | 'reports' | 'notifications' | 'settings';

export default function App() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null);
  const [pushSubCount, setPushSubCount] = useState(0);

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [myTasks, setMyTasks] = useState<TaskItem[]>([]);
  const [teamTasks, setTeamTasks] = useState<TaskItem[]>([]);
  const [overviewStats, setOverviewStats] = useState<OverviewStats | null>(null);
  const [byDepartment, setByDepartment] = useState<DeptProgress[]>([]);
  const [byEmployee, setByEmployee] = useState<EmployeeProgress[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reminderLogs, setReminderLogs] = useState<ReminderLogItem[]>([]);
  const [backups, setBackups] = useState<BackupItem[]>([]);

  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [tasksScope, setTasksScope] = useState<'mine' | 'team'>('mine');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Sync initial URL view parameter (from Web Push click)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'notifications') {
      setActiveView('notifications');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setWorkspaces([]);
        setActiveWorkspaceId(null);
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(
    async (ws: WorkspaceSummary) => {
      const canManage = ws.role === 'admin' || ws.role === 'manager';
      const isAdmin = ws.role === 'admin';

      const [metaRes, mineRes, teamRes, ovRes, notifRes, logsRes, backupsRes] =
        await Promise.all([
          authFetch(`/api/workspaces/${ws.id}/meta`),
          authFetch(`/api/tasks?workspaceId=${ws.id}&scope=mine`),
          canManage
            ? authFetch(`/api/tasks?workspaceId=${ws.id}&scope=team`)
            : Promise.resolve(null),
          authFetch(`/api/workspaces/${ws.id}/overview`),
          authFetch(`/api/notifications?workspaceId=${ws.id}`),
          canManage
            ? authFetch(`/api/workspaces/${ws.id}/reminders/logs`)
            : Promise.resolve(null),
          isAdmin
            ? authFetch(`/api/workspaces/${ws.id}/backups`)
            : Promise.resolve(null),
        ]);

      if (metaRes.ok) {
        const meta = await metaRes.json();
        setMembers(meta.members ?? []);
        setDepartments(meta.departments ?? []);
        setProjects(meta.projects ?? []);
      }
      if (mineRes.ok) {
        const mine = await mineRes.json();
        setMyTasks(mine.tasks ?? []);
      }
      if (teamRes && teamRes.ok) {
        const team = await teamRes.json();
        setTeamTasks(team.tasks ?? []);
      } else {
        setTeamTasks([]);
      }
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setOverviewStats(ov.stats ?? null);
        setByDepartment(ov.byDepartment ?? []);
        setByEmployee(ov.byEmployee ?? []);
      }
      if (notifRes.ok) {
        const n = await notifRes.json();
        setNotifications(n.notifications ?? []);
        setUnreadCount(n.unreadCount ?? 0);
      }
      if (logsRes && logsRes.ok) {
        const l = await logsRes.json();
        setReminderLogs(l.logs ?? []);
      } else {
        setReminderLogs([]);
      }
      if (backupsRes && backupsRes.ok) {
        const b = await backupsRes.json();
        setBackups(b.backups ?? []);
      } else {
        setBackups([]);
      }
    },
    [],
  );

  const loadAccount = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setErrorBanner('');
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not load your account.');
      }
      const data = await res.json();
      setProfile(data.user);
      setPushSubCount(data.pushSubscriptionCount ?? 0);
      const wsList: WorkspaceSummary[] = data.workspaces ?? [];
      setWorkspaces(wsList);

      if (wsList.length > 0) {
        const savedId = Number(window.localStorage.getItem('wu_active_ws') || '0');
        const target =
          wsList.find((w) => w.id === activeWorkspaceId) ??
          wsList.find((w) => w.id === savedId) ??
          wsList[0];
        setActiveWorkspaceId(target.id);
        window.localStorage.setItem('wu_active_ws', String(target.id));
        await loadWorkspaceData(target);
      } else {
        setActiveWorkspaceId(null);
      }
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to connect to the server.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, loadWorkspaceData]);

  useEffect(() => {
    if (authReady && fbUser) {
      void loadAccount();
    }
  }, [authReady, fbUser]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  // Open task from deep-link (?task=ID) once tasks load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const taskIdParam = params.get('task');
    if (!taskIdParam) return;
    const id = Number(taskIdParam);
    const match = [...myTasks, ...teamTasks].find((t) => t.id === id);
    if (match) {
      setEditingTask(match);
      setModalOpen(true);
      params.delete('task');
      const next = params.toString();
      window.history.replaceState(
        {},
        '',
        next ? `${window.location.pathname}?${next}` : window.location.pathname,
      );
    }
  }, [myTasks, teamTasks]);

  const handleWorkspaceSwitch = async (id: number) => {
    const target = workspaces.find((w) => w.id === id);
    if (!target) return;
    setActiveWorkspaceId(id);
    window.localStorage.setItem('wu_active_ws', String(id));
    setTasksScope('mine');
    setLoading(true);
    try {
      await loadWorkspaceData(target);
    } finally {
      setLoading(false);
    }
  };

  const refreshActiveWorkspace = async () => {
    await loadAccount();
  };

  const handleToggleComplete = async (task: TaskItem) => {
    const nextStatus = task.status === 'completed' ? 'in_progress' : 'completed';
    const res = await authFetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok && activeWorkspace) {
      await loadWorkspaceData(activeWorkspace);
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    const res = await authFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
    if (res.ok && activeWorkspace) {
      await loadWorkspaceData(activeWorkspace);
    }
  };

  const openNewTask = () => {
    setEditingTask(null);
    setModalOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9]">
        <div className="text-sm font-medium text-slate-600">Loading WorkUpdate…</div>
      </div>
    );
  }

  if (!fbUser) {
    return <AuthView />;
  }

  if (loading && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9]">
        <div className="text-sm font-medium text-slate-600">
          Preparing your workspace…
        </div>
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <WorkspaceOnboarding
        userName={profile?.fullName || fbUser.displayName || fbUser.email || ''}
        onComplete={loadAccount}
      />
    );
  }

  const isManager =
    activeWorkspace.role === 'admin' || activeWorkspace.role === 'manager';

  const navItems: Array<{
    id: ViewId;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    hidden?: boolean;
  }> = [
    { id: 'dashboard', label: 'My Dashboard', icon: LayoutDashboard },
    { id: 'tasks', label: 'Work Updates', icon: CheckSquare },
    { id: 'team', label: 'Team Overview', icon: Users, hidden: !isManager },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleNav = (id: ViewId) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F2447] text-white">
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/src/assets/images/workupdate_app_icon_1798810037044.jpg"
            alt="WorkUpdate"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover shrink-0 border border-white/15"
          />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap truncate">
            WorkUpdate
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="rounded-md p-1 text-slate-300 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Workspace selector */}
      <div className="px-4 py-4 border-b border-white/10">
        <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
          Active Workspace
        </label>
        <select
          value={activeWorkspace.id}
          onChange={(e) => void handleWorkspaceSwitch(Number(e.target.value))}
          className="w-full rounded-lg border border-white/15 bg-[#16325C] px-2.5 py-2 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-blue-300/40"
        >
          {workspaces.map((w) => (
            <option key={w.id} value={w.id} className="bg-[#0F2447] text-white">
              {w.name} ({w.role})
            </option>
          ))}
        </select>
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems
          .filter((item) => !item.hidden)
          .map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      {/* Install & Profile footer */}
      <div className="border-t border-white/10 p-4 space-y-3">
        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">
              {profile?.fullName || fbUser.displayName || 'Team Member'}
            </div>
            <div className="truncate text-[11px] text-slate-300 capitalize">
              {activeWorkspace.role} · {activeWorkspace.department}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm font-medium text-slate-500">
              {activeWorkspace.name} /{' '}
              <span className="text-[#0F2447] font-semibold">
                {navItems.find((i) => i.id === activeView)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNav('notifications')}
              aria-label="Open notifications"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-600" />
              )}
            </button>
            <button
              type="button"
              onClick={openNewTask}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2447] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16325C] transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Update</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </header>

        {/* Main view */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1360px] w-full mx-auto">
          {errorBanner && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {errorBanner}
            </div>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              userName={profile?.fullName || fbUser.displayName || ''}
              workspaceName={activeWorkspace.name}
              tasks={myTasks}
              onNewTask={openNewTask}
              onEditTask={openEditTask}
              onToggleComplete={handleToggleComplete}
              onNavigateTasks={() => setActiveView('tasks')}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView
              tasks={tasksScope === 'team' && isManager ? teamTasks : myTasks}
              scope={tasksScope}
              onScopeChange={setTasksScope}
              userRole={activeWorkspace.role}
              currentUserId={profile!.id}
              departments={departments}
              loading={loading}
              onNewTask={openNewTask}
              onEditTask={openEditTask}
              onDeleteTask={handleDeleteTask}
              onToggleComplete={handleToggleComplete}
            />
          )}

          {activeView === 'team' && isManager && (
            <ManagerDashboardView
              stats={overviewStats}
              byDepartment={byDepartment}
              byEmployee={byEmployee}
              teamTasks={teamTasks}
              onNewTask={openNewTask}
              onEditTask={openEditTask}
            />
          )}

          {activeView === 'reports' && (
            <ReportsView
              workspaceName={activeWorkspace.name}
              userRole={activeWorkspace.role}
              myTasks={myTasks}
              teamTasks={teamTasks}
              members={members}
              departments={departments}
            />
          )}

          {activeView === 'notifications' && (
            <NotificationsView
              workspaceId={activeWorkspace.id}
              userRole={activeWorkspace.role}
              pushSubscriptionCount={pushSubCount}
              notifications={notifications}
              reminderLogs={reminderLogs}
              onRefresh={refreshActiveWorkspace}
            />
          )}

          {activeView === 'settings' && profile && (
            <WorkspaceSettingsView
              user={profile}
              workspace={activeWorkspace}
              members={members}
              departments={departments}
              projects={projects}
              backups={backups}
              onRefresh={refreshActiveWorkspace}
            />
          )}
        </main>
      </div>

      {/* Global Task Modal */}
      {profile && (
        <TaskModal
          open={modalOpen}
          workspaceId={activeWorkspace.id}
          currentUserId={profile.id}
          userRole={activeWorkspace.role}
          task={editingTask}
          members={members}
          departments={departments}
          projects={projects}
          onClose={() => setModalOpen(false)}
          onSaved={refreshActiveWorkspace}
        />
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="no-print fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="h-4 w-4 shrink-0" />
          Offline Mode — Viewing cached app shell
        </div>
      )}
    </div>
  );
}
