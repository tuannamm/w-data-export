import type { CellValue, ExportColumn } from '../model';

export type Locale = 'vi' | 'en';
export type Labels = Record<string, { vi: string; en: string }>;

export function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

export function instant(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string' || value.length === 0) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function minutesToHours(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round((value / 60) * 100) / 100;
}

export function label(map: Labels, value: unknown, locale: Locale): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  return map[value]?.[locale] ?? value;
}

export function formatCustomFieldValue(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '')).filter(Boolean).join(', ');
  }
  return JSON.stringify(value);
}

export async function taskCustomFieldColumns(
  rows: AsyncIterable<any>,
): Promise<ExportColumn[]> {
  const keys = new Set<string>();
  for await (const row of rows) {
    const fields = row?.customFields;
    if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
      for (const key of Object.keys(fields)) keys.add(key);
    }
  }
  return [...keys].sort().map((fieldKey) => ({
    key: `customFields.${fieldKey}`,
    header: { vi: fieldKey, en: fieldKey },
    value: (row) => formatCustomFieldValue(row?.customFields?.[fieldKey]),
  }));
}

export const PROJECT_STATUS: Labels = {
  active: { vi: 'Đang hoạt động', en: 'Active' },
  submitted: { vi: 'Chờ duyệt', en: 'Pending review' },
  completed: { vi: 'Hoàn tất', en: 'Completed' },
  archived: { vi: 'Đã lưu trữ', en: 'Archived' },
};

export const TASK_STATUS: Labels = {
  todo: { vi: 'Cần làm', en: 'To do' },
  in_progress: { vi: 'Đang làm', en: 'In progress' },
  in_review: { vi: 'Chờ duyệt', en: 'In review' },
  done: { vi: 'Hoàn thành', en: 'Done' },
};

export const TASK_PRIORITY: Labels = {
  low: { vi: 'Thấp', en: 'Low' },
  medium: { vi: 'Trung bình', en: 'Medium' },
  high: { vi: 'Cao', en: 'High' },
  urgent: { vi: 'Khẩn cấp', en: 'Urgent' },
};

export const MEMBER_ROLE: Labels = {
  manager: { vi: 'Quản lý', en: 'Manager' },
  member: { vi: 'Thành viên', en: 'Member' },
};

export const TIMESHEET_STATUS: Labels = {
  draft: { vi: 'Nháp', en: 'Draft' },
  submitted: { vi: 'Đã gửi', en: 'Submitted' },
  approved: { vi: 'Đã duyệt', en: 'Approved' },
  rejected: { vi: 'Từ chối', en: 'Rejected' },
};

export const APPROVAL_STATUS: Labels = {
  pending: { vi: 'Chờ duyệt', en: 'Pending' },
  approved: { vi: 'Đã duyệt', en: 'Approved' },
  rejected: { vi: 'Đã từ chối', en: 'Rejected' },
};

export const APPROVAL_SUBJECT_TYPE: Labels = {
  project: { vi: 'Dự án', en: 'Project' },
  task: { vi: 'Công việc', en: 'Task' },
  timesheet: { vi: 'Bảng chấm công', en: 'Timesheet' },
};

export const ROLE_KIND: Labels = {
  system: { vi: 'Hệ thống', en: 'System' },
  default: { vi: 'Mặc định', en: 'Default' },
  custom: { vi: 'Tuỳ chỉnh', en: 'Custom' },
};

export const TYPE_COLOR: Labels = {
  brand: { vi: 'Xanh dương', en: 'Blue' },
  ok: { vi: 'Xanh lá', en: 'Green' },
  warn: { vi: 'Vàng', en: 'Yellow' },
  err: { vi: 'Đỏ', en: 'Red' },
  neutral: { vi: 'Xám', en: 'Gray' },
  violet: { vi: 'Tím', en: 'Purple' },
};

export const BUDGET_LEVEL: Labels = {
  none: { vi: 'Không giới hạn', en: 'Unlimited' },
  ok: { vi: 'Trong ngân sách', en: 'Within budget' },
  warn: { vi: 'Sắp vượt ngân sách', en: 'Approaching budget' },
  over: { vi: 'Vượt ngân sách', en: 'Over budget' },
};

export const READINESS_REASON: Labels = {
  NO_TASKS: { vi: 'Dự án chưa có công việc', en: 'The project has no tasks' },
  TASK_NOT_DONE: { vi: 'Còn công việc chưa hoàn thành', en: 'Some tasks are incomplete' },
  WEEK_NOT_APPROVED: {
    vi: 'Còn tuần chấm công chưa được duyệt',
    en: 'Some timesheet weeks are not approved',
  },
  APPROVAL_PENDING: {
    vi: 'Còn yêu cầu phê duyệt đang chờ',
    en: 'An approval request is pending',
  },
};

export const ACTIVITY_TYPE: Labels = {
  project: { vi: 'Dự án', en: 'Project' },
  task: { vi: 'Công việc', en: 'Task' },
  timesheet: { vi: 'Bảng chấm công', en: 'Timesheet' },
  approval_request: { vi: 'Phê duyệt', en: 'Approval' },
  project_type: { vi: 'Loại dự án', en: 'Project type' },
  task_type: { vi: 'Loại công việc', en: 'Task type' },
  user: { vi: 'Hồ sơ người dùng', en: 'User profile' },
  time_entry: { vi: 'Bản ghi chấm công', en: 'Time entry' },
};

export const ACTIVITY_ACTION: Labels = {
  'project.created': { vi: 'đã tạo dự án', en: 'created project' },
  'project.updated': { vi: 'đã cập nhật dự án', en: 'updated project' },
  'project.archived': { vi: 'đã lưu trữ dự án', en: 'archived project' },
  'project.restored': { vi: 'đã khôi phục dự án', en: 'restored project' },
  'project.deleted': { vi: 'đã xóa dự án', en: 'deleted project' },
  'project.manager_changed': { vi: 'đã đổi quản lý dự án', en: 'changed the project manager' },
  'project.member_added': { vi: 'đã thêm thành viên vào dự án', en: 'added a project member' },
  'project.member_removed': { vi: 'đã gỡ thành viên khỏi dự án', en: 'removed a project member' },
  'project.budget_changed': { vi: 'đã cập nhật ngân sách dự án', en: 'updated the project budget' },
  'project.submitted': { vi: 'đã nộp dự án để duyệt', en: 'submitted the project for approval' },
  'project.review_approved': { vi: 'đã phê duyệt hoàn tất dự án', en: 'approved project completion' },
  'project.review_rejected': { vi: 'đã từ chối duyệt dự án', en: 'rejected project approval' },
  'project.review_entry_changed': {
    vi: 'đã thay đổi bản ghi chấm công khi xem xét dự án',
    en: 'changed a time entry during project review',
  },
  'task.created': { vi: 'đã tạo công việc', en: 'created task' },
  'task.updated': { vi: 'đã cập nhật công việc', en: 'updated task' },
  'task.assigned': { vi: 'đã giao công việc', en: 'assigned task' },
  'task.status_changed': { vi: 'đã đổi trạng thái công việc', en: 'changed task status' },
  'task.review_requested': { vi: 'đã gửi duyệt công việc', en: 'requested task approval' },
  'task.completed': { vi: 'đã hoàn thành công việc', en: 'completed task' },
  'task.deleted': { vi: 'đã xóa công việc', en: 'deleted task' },
  'task.type_changed': { vi: 'đã đổi loại của công việc', en: 'changed task type' },
  'task.custom_fields_changed': {
    vi: 'đã cập nhật thông tin bổ sung của công việc',
    en: 'updated additional task fields',
  },
  'project_type.created': { vi: 'đã tạo loại dự án', en: 'created a project type' },
  'project_type.updated': { vi: 'đã cập nhật loại dự án', en: 'updated a project type' },
  'project_type.activated': { vi: 'đã dùng lại loại dự án', en: 'reactivated a project type' },
  'project_type.deactivated': { vi: 'đã ngừng dùng loại dự án', en: 'deactivated a project type' },
  'task_type.created': { vi: 'đã tạo loại công việc', en: 'created a task type' },
  'task_type.updated': { vi: 'đã cập nhật loại công việc', en: 'updated a task type' },
  'task_type.activated': { vi: 'đã dùng lại loại công việc', en: 'reactivated a task type' },
  'task_type.deactivated': { vi: 'đã ngừng dùng loại công việc', en: 'deactivated a task type' },
  'timesheet.submitted': { vi: 'đã gửi duyệt bảng chấm công', en: 'submitted a timesheet for approval' },
  'timesheet.approved': { vi: 'đã phê duyệt bảng chấm công', en: 'approved a timesheet' },
  'timesheet.rejected': { vi: 'đã từ chối bảng chấm công', en: 'rejected a timesheet' },
  'time_entry.created': { vi: 'đã thêm bản ghi chấm công', en: 'added a time entry' },
  'time_entry.updated': { vi: 'đã chỉnh sửa bản ghi chấm công', en: 'edited a time entry' },
  'time_entry.deleted': { vi: 'đã xóa bản ghi chấm công', en: 'deleted a time entry' },
  'approval_request.created': {
    vi: 'đã tạo yêu cầu phê duyệt cho',
    en: 'created an approval request for',
  },
  'approval_request.approved': { vi: 'đã phê duyệt', en: 'approved' },
  'approval_request.rejected': { vi: 'đã từ chối', en: 'rejected' },
  'user.created': { vi: 'đã tạo tài khoản người dùng', en: 'created a user account' },
  'user.status_changed': { vi: 'đã đổi trạng thái tài khoản', en: 'changed account status' },
  'user.password_reset': { vi: 'đã reset mật khẩu của', en: 'reset password' },
};
