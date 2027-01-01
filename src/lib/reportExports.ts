import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { TaskItem } from '../types.ts';

function formatDate(iso: string): string {
  if (!iso) return '—';
  return new Date(iso).toISOString().slice(0, 10);
}

function formatStatusLabel(t: TaskItem): string {
  if (t.status === 'completed') return 'Completed';
  if (t.isOverdue) return 'Overdue';
  if (t.status === 'in_progress') return 'In Progress';
  return 'Pending';
}

function formatPriorityLabel(p: string): string {
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function buildRows(tasks: TaskItem[]) {
  return tasks.map((t) => ({
    Title: t.title,
    Department: t.department,
    Project: t.project,
    Assignee: t.assignee?.fullName || t.assignee?.email || '—',
    Priority: formatPriorityLabel(t.priority),
    Status: formatStatusLabel(t),
    'Start Date': formatDate(t.startDate),
    Deadline: formatDate(t.deadlineDate),
    Completed: t.completedAt ? formatDate(t.completedAt) : '—',
    Remarks: t.remarks || '',
    'Next Actions': t.nextActions || '',
  }));
}

export function exportTasksToCsv(tasks: TaskItem[], filenameBase: string): void {
  const rows = buildRows(tasks);
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenameBase}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportTasksToExcel(tasks: TaskItem[], filenameBase: string): void {
  const rows = buildRows(tasks);
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Work Report');
  XLSX.writeFile(wb, `${filenameBase}.xlsx`);
}

export function exportTasksToPdf(
  tasks: TaskItem[],
  workspaceName: string,
  periodLabel: string,
  filenameBase: string,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const overdue = tasks.filter((t) => t.isOverdue).length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress' && !t.isOverdue).length;

  doc.setFillColor(15, 36, 71);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('WorkUpdate – Work Management Report', 40, 32);
  doc.setFontSize(10);
  doc.text(
    `${workspaceName}  ·  ${periodLabel}  ·  Generated ${new Date().toISOString().slice(0, 10)}`,
    40,
    50,
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(
    `Summary:  Total Tasks: ${total}    Completed: ${completed}    In Progress: ${inProgress}    Overdue: ${overdue}`,
    40,
    92,
  );

  autoTable(doc, {
    startY: 108,
    head: [
      ['Task Title', 'Department', 'Project', 'Assignee', 'Priority', 'Status', 'Start', 'Deadline', 'Next Actions'],
    ],
    body: tasks.map((t) => [
      t.title,
      t.department,
      t.project,
      t.assignee?.fullName || t.assignee?.email || '—',
      formatPriorityLabel(t.priority),
      formatStatusLabel(t),
      formatDate(t.startDate),
      formatDate(t.deadlineDate),
      t.nextActions || t.remarks || '—',
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [15, 36, 71],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(`${filenameBase}.pdf`);
}
