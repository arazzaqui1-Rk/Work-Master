import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  DepartmentItem,
  ProjectItem,
  Role,
  TaskAttachment,
  TaskItem,
  TaskPriority,
  TaskStatus,
  WorkspaceMember,
} from '../types.ts';

interface Props {
  open: boolean;
  workspaceId: number;
  currentUserId: number;
  userRole: Role;
  task: TaskItem | null;
  members: WorkspaceMember[];
  departments: DepartmentItem[];
  projects: ProjectItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

function toInputDate(iso?: string): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  return new Date(iso).toISOString().slice(0, 10);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TaskModal: React.FC<Props> = ({
  open,
  workspaceId,
  currentUserId,
  userRole,
  task,
  members,
  departments,
  projects,
  onClose,
  onSaved,
}) => {
  const canAssignOthers = userRole === 'admin' || userRole === 'manager';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('Operations');
  const [project, setProject] = useState('Daily Operations');
  const [assigneeUserId, setAssigneeUserId] = useState(currentUserId);
  const [startDate, setStartDate] = useState(toInputDate());
  const [deadlineDate, setDeadlineDate] = useState(
    toInputDate(new Date(Date.now() + 3 * 86400 * 1000).toISOString()),
  );
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [remarks, setRemarks] = useState('');
  const [nextActions, setNextActions] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPendingFiles([]);
    if (task) {
      setTitle(task.title);
      setDescription(task.description);
      setDepartment(task.department);
      setProject(task.project);
      setAssigneeUserId(task.assigneeUserId);
      setStartDate(toInputDate(task.startDate));
      setDeadlineDate(toInputDate(task.deadlineDate));
      setStatus(task.status);
      setPriority(task.priority);
      setRemarks(task.remarks);
      setNextActions(task.nextActions);
      setIsPrivate(task.isPrivate);
      setAttachments(task.attachments ?? []);
    } else {
      setTitle('');
      setDescription('');
      setDepartment(departments[0]?.name || 'Operations');
      setProject(projects[0]?.name || 'Daily Operations');
      setAssigneeUserId(currentUserId);
      setStartDate(toInputDate());
      setDeadlineDate(
        toInputDate(new Date(Date.now() + 3 * 86400 * 1000).toISOString()),
      );
      setStatus('pending');
      setPriority('medium');
      setRemarks('');
      setNextActions('');
      setIsPrivate(false);
      setAttachments([]);
    }
  }, [open, task, currentUserId, departments, projects]);

  if (!open) return null;

  const uploadFileToTask = async (taskId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await authFetch(`/api/tasks/${taskId}/attachments`, {
      method: 'POST',
      body: fd,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Failed to upload ${file.name}`);
    }
    const data = (await res.json()) as { attachment: TaskAttachment };
    return data.attachment;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (task) {
      setUploading(true);
      setError('');
      try {
        for (const f of files) {
          const uploaded = await uploadFileToTask(task.id, f);
          setAttachments((prev) => [...prev, uploaded]);
        }
        await onSaved();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'File upload failed.');
      } finally {
        setUploading(false);
      }
    } else {
      setPendingFiles((prev) => [...prev, ...files]);
    }
  };

  const handleDownloadAttachment = async (att: TaskAttachment) => {
    try {
      const res = await authFetch(`/api/attachments/${att.id}`);
      if (!res.ok) throw new Error('Download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to download file.');
    }
  };

  const handleDeleteAttachment = async (attId: number) => {
    try {
      const res = await authFetch(`/api/attachments/${attId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Unable to remove file.');
      setAttachments((prev) => prev.filter((a) => a.id !== attId));
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete attachment.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    if (!deadlineDate) {
      setError('A deadline date is mandatory.');
      return;
    }
    if (deadlineDate < startDate) {
      setError('Deadline date must be on or after the start date.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        workspaceId,
        title: title.trim(),
        description: description.trim(),
        department: department.trim() || 'General',
        project: project.trim() || 'General',
        assigneeUserId: canAssignOthers ? assigneeUserId : currentUserId,
        startDate: `${startDate}T09:00:00.000Z`,
        deadlineDate: `${deadlineDate}T18:00:00.000Z`,
        status,
        priority,
        remarks: remarks.trim(),
        nextActions: nextActions.trim(),
        isPrivate,
      };

      let savedTaskId = task?.id ?? 0;

      if (task) {
        const res = await authFetch(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Could not update task.');
        }
      } else {
        const res = await authFetch('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Could not create task.');
        }
        const data = (await res.json()) as { task: { id: number } };
        savedTaskId = data.task.id;

        for (const f of pendingFiles) {
          await uploadFileToTask(savedTaskId, f);
        }
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F2447]">
              {task ? 'Edit Work Update' : 'New Work Update'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Smart deadline reminders run automatically until marked completed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Task Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Monthly Inventory Reconciliation"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope, key deliverables, or reference details."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <input
                type="text"
                list="dept-options"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
              <datalist id="dept-options">
                {departments.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project
              </label>
              <input
                type="text"
                list="project-options"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
              <datalist id="project-options">
                {projects.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Deadline Date (Mandatory) *
              </label>
              <input
                type="date"
                required
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assign To
              </label>
              <select
                disabled={!canAssignOthers}
                value={assigneeUserId}
                onChange={(e) => setAssigneeUserId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              >
                {members
                  .filter((m) => m.isActive)
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.fullName || m.email}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Remarks / Progress Notes
              </label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Latest update or blockers."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Next Actions
              </label>
              <textarea
                rows={2}
                value={nextActions}
                onChange={(e) => setNextActions(e.target.value)}
                placeholder="Immediate follow-up step."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#0F2447] focus:ring-[#0F2447]"
            />
            <span>
              Keep this task private (visible only to me and the assignee)
            </span>
          </label>

          {/* Attachments */}
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                Attachments (Photos & Documents, max 5 MB each)
              </span>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Paperclip className="h-3.5 w-3.5" />
                {uploading ? 'Uploading…' : 'Attach File'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </div>

            {(attachments.length > 0 || pendingFiles.length > 0) && (
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {attachments.map((att) => (
                  <li
                    key={att.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {att.mimeType.startsWith('image/') ? (
                        <ImageIcon className="h-4 w-4 text-slate-400 shrink-0" />
                      ) : (
                        <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate font-medium text-slate-800">
                        {att.originalName}
                      </span>
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {formatBytes(att.sizeBytes)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment(att)}
                        aria-label={`Download ${att.originalName}`}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-[#0F2447]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttachment(att.id)}
                        aria-label={`Remove ${att.originalName}`}
                        className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
                {pendingFiles.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs bg-slate-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate text-slate-700">{file.name}</span>
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {formatBytes(file.size)} · Ready to upload
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove queued file"
                      className="rounded p-1 text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0F2447] px-5 py-2 text-sm font-semibold text-white hover:bg-[#16325C] transition disabled:opacity-60"
            >
              {busy ? 'Saving…' : task ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
