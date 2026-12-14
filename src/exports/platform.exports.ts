import type { ExportColumn, ExportDefinition, RowContext } from '../model';
import {
  ACTIVITY_ACTION,
  ACTIVITY_TYPE,
  APPROVAL_STATUS,
  APPROVAL_SUBJECT_TYPE,
  bool,
  BUDGET_LEVEL,
  instant,
  label,
  minutesToHours,
  num,
  PROJECT_STATUS,
  READINESS_REASON,
  ROLE_KIND,
  str,
} from './helpers';

const systemLabel = (locale: 'vi' | 'en') => (locale === 'vi' ? 'Hệ thống' : 'System');

function activityActorName(row: any, ctx: RowContext): string | null {
  const actor = row?.actor;
  if (!actor) return null;
  if (actor.type === 'system') return str(actor.label) ?? systemLabel(ctx.locale);
  return str(actor.label) ?? (ctx.userName(str(actor.id)) || null);
}

const activityColumns = (includeProject: boolean): ExportColumn[] => [
  {
    key: 'occurredAt',
    header: { vi: 'Thời gian', en: 'Time' },
    value: (row) => instant(row.occurredAt),
  },
  {
    key: 'actor',
    header: { vi: 'Người thực hiện', en: 'Actor' },
    value: (row, ctx) => activityActorName(row, ctx),
  },
  {
    key: 'type',
    header: { vi: 'Loại', en: 'Type' },
    value: (row, ctx) => label(ACTIVITY_TYPE, row.type, ctx.locale),
  },
  {
    key: 'action',
    header: { vi: 'Hoạt động', en: 'Activity' },
    value: (row, ctx) => {
      const combined = row.type && row.action ? `${row.type}.${row.action}` : null;
      return label(ACTIVITY_ACTION, combined ?? row.action, ctx.locale);
    },
  },
  {
    key: 'target',
    header: { vi: 'Đối tượng', en: 'Target' },
    value: (row) => str(row.target?.label) ?? str(row.target?.id),
  },
  ...(includeProject
    ? [
        {
          key: 'project',
          header: { vi: 'Dự án', en: 'Project' },
          value: (row: any, ctx: RowContext) =>
            str(row.scope?.label) ??
            (row.scope?.projectId ? ctx.projectName(row.scope.projectId) || null : null),
        },
      ]
    : []),
];

const approvalColumns: ExportColumn[] = [
  {
    key: 'subjectType',
    header: { vi: 'Loại', en: 'Type' },
    value: (row, ctx) => label(APPROVAL_SUBJECT_TYPE, row.subject?.type, ctx.locale),
  },
  {
    key: 'subjectLabel',
    header: { vi: 'Yêu cầu', en: 'Request' },
    value: (row) => str(row.subject?.label) ?? str(row.subject?.id),
  },
  {
    key: 'project',
    header: { vi: 'Dự án', en: 'Project' },
    value: (row, ctx) =>
      str(row.scope?.label) ??
      (row.scope?.projectId ? ctx.projectName(row.scope.projectId) || null : null),
  },
  {
    key: 'status',
    header: { vi: 'Trạng thái', en: 'Status' },
    value: (row, ctx) => label(APPROVAL_STATUS, row.status, ctx.locale),
  },
  {
    key: 'requestedBy',
    header: { vi: 'Người gửi', en: 'Requested by' },
    value: (row, ctx) => {
      const req = row?.requestedBy;
      if (!req) return null;
      return req.type === 'system' ? systemLabel(ctx.locale) : ctx.userName(str(req.id)) || null;
    },
  },
  {
    key: 'createdAt',
    header: { vi: 'Ngày gửi', en: 'Submitted' },
    value: (row) => instant(row.createdAt),
  },
  {
    key: 'decidedBy',
    header: { vi: 'Người quyết định', en: 'Decided by' },
    value: (row, ctx) =>
      row.decision?.auto
        ? systemLabel(ctx.locale)
        : row.decision?.by
          ? ctx.userName(row.decision.by) || null
          : null,
  },
  {
    key: 'decidedAt',
    header: { vi: 'Thời gian quyết định', en: 'Decided at' },
    value: (row) => instant(row.decision?.at),
  },
  {
    key: 'decisionNote',
    header: { vi: 'Ghi chú', en: 'Note' },
    value: (row) => str(row.decision?.note),
  },
];

const approvalExport = (
  type: string,
  pattern: string,
  requiredPermissions: string[],
): ExportDefinition => ({
  type,
  service: 'w-manage-approval',
  pattern,
  requiredPermissions,
  forwardPermissions: true,
  params: [],
  filters: ['status', 'subjectType', 'projectId'],
  paginated: true,
  lookups: ['users', 'projects'],
  columns: approvalColumns,
});

export const PLATFORM_EXPORTS: ExportDefinition[] = [
  {
    type: 'activities',
    service: 'w-activity-log',
    pattern: 'activity.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: [
      'actorId',
      'targetType',
      'targetId',
      'type',
      'action',
      'from',
      'to',
      'projectId',
      'kind',
      'sort',
      'order',
    ],
    paginated: true,
    lookups: ['users', 'projects'],
    columns: activityColumns(true),
  },
  {
    type: 'project-activities',
    service: 'w-resource-management',
    pattern: 'projects.activities.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: ['projectId'],
    filters: ['actorId', 'targetType', 'targetId', 'type', 'action', 'from', 'to', 'sort', 'order'],
    paginated: true,
    lookups: ['users'],
    columns: activityColumns(false),
  },
  approvalExport('approvals-inbox', 'approval.inbox.list', []),
  approvalExport('my-approvals', 'approval.mine.list', []),
  approvalExport('approvals-all', 'approval.list', ['approvals:read-all']),
  {
    type: 'users',
    service: 'w-identity',
    pattern: 'identity.users.list',
    requiredPermissions: ['users:read'],
    forwardPermissions: false,
    params: [],
    filters: ['search', 'enabled'],
    paginated: true,
    columns: [
      { key: 'username', header: { vi: 'Tên đăng nhập', en: 'Username' }, value: (row) => str(row.username) },
      { key: 'email', header: { vi: 'Email', en: 'Email' }, value: (row) => str(row.email) },
      { key: 'firstName', header: { vi: 'Tên', en: 'First name' }, value: (row) => str(row.firstName) },
      { key: 'lastName', header: { vi: 'Họ', en: 'Last name' }, value: (row) => str(row.lastName) },
      {
        key: 'enabled',
        header: { vi: 'Trạng thái', en: 'Status' },
        value: (row, ctx) =>
          typeof row.enabled === 'boolean'
            ? ctx.locale === 'vi'
              ? row.enabled
                ? 'Đang hoạt động'
                : 'Đã vô hiệu hoá'
              : row.enabled
                ? 'Active'
                : 'Disabled'
            : null,
      },
      {
        key: 'emailVerified',
        header: { vi: 'Email đã xác minh', en: 'Email verified' },
        value: (row) => bool(row.emailVerified),
      },
    ],
  },
  {
    type: 'directory-users',
    service: 'w-identity',
    pattern: 'identity.directory.list',
    requiredPermissions: [],
    forwardPermissions: false,
    params: [],
    filters: ['search', 'ids'],
    paginated: true,
    columns: [
      { key: 'username', header: { vi: 'Tên đăng nhập', en: 'Username' }, value: (row) => str(row.username) },
      { key: 'displayName', header: { vi: 'Tên hiển thị', en: 'Display name' }, value: (row) => str(row.displayName) },
    ],
  },
  {
    type: 'roles',
    service: 'w-authorization',
    pattern: 'authorization.roles.list',
    requiredPermissions: ['roles:read'],
    forwardPermissions: false,
    params: [],
    filters: [],
    paginated: false,
    columns: [
      { key: 'key', header: { vi: 'Mã', en: 'Key' }, value: (row) => str(row.key) },
      { key: 'name', header: { vi: 'Tên hiển thị', en: 'Display name' }, value: (row) => str(row.name) },
      {
        key: 'kind',
        header: { vi: 'Loại', en: 'Type' },
        value: (row, ctx) => label(ROLE_KIND, row.kind, ctx.locale),
      },
      { key: 'description', header: { vi: 'Mô tả', en: 'Description' }, value: (row) => str(row.description) },
      {
        key: 'userCount',
        header: { vi: 'Số người dùng', en: 'Users' },
        value: (row) => num(row.userCount),
      },
      {
        key: 'permissions',
        header: { vi: 'Quyền', en: 'Permissions' },
        value: (row) => (Array.isArray(row.permissionKeys) ? row.permissionKeys.join(', ') : null),
      },
      {
        key: 'createdAt',
        header: { vi: 'Ngày tạo', en: 'Created' },
        value: (row) => instant(row.createdAt),
      },
    ],
  },
  {
    type: 'role-users',
    service: 'w-authorization',
    pattern: 'authorization.roles.listUsers',
    requiredPermissions: ['roles:read'],
    forwardPermissions: false,
    params: ['key'],
    filters: [],
    paginated: true,
    lookups: ['users'],
    columns: [
      {
        key: 'user',
        header: { vi: 'Người dùng', en: 'User' },
        value: (row, ctx) => ctx.userName(str(row.userId)) || null,
      },
      {
        key: 'assignedBy',
        header: { vi: 'Gán bởi', en: 'Assigned by' },
        value: (row, ctx) => ctx.userName(str(row.assignedBy)) || null,
      },
      {
        key: 'assignedAt',
        header: { vi: 'Gán lúc', en: 'Assigned at' },
        value: (row) => instant(row.assignedAt),
      },
    ],
  },
  {
    type: 'permissions',
    service: 'w-authorization',
    pattern: 'authorization.permissions.list',
    requiredPermissions: ['permissions:read'],
    forwardPermissions: false,
    params: [],
    filters: [],
    paginated: false,
    columns: [
      { key: 'key', header: { vi: 'Mã', en: 'Key' }, value: (row) => str(row.key) },
      { key: 'description', header: { vi: 'Mô tả', en: 'Description' }, value: (row) => str(row.description) },
    ],
  },
  {
    type: 'notifications',
    service: 'w-notification',
    pattern: 'notification.list',
    requiredPermissions: [],
    forwardPermissions: false,
    params: [],
    filters: ['unread'],
    paginated: true,
    columns: [
      {
        key: 'title',
        header: { vi: 'Tiêu đề', en: 'Title' },
        value: (row, ctx) => str(row.content?.[ctx.locale]?.title) ?? str(row.title),
      },
      {
        key: 'body',
        header: { vi: 'Nội dung', en: 'Body' },
        value: (row, ctx) => str(row.content?.[ctx.locale]?.body) ?? str(row.body),
      },
      {
        key: 'status',
        header: { vi: 'Trạng thái', en: 'Status' },
        value: (row, ctx) =>
          ctx.locale === 'vi'
            ? row.readAt
              ? 'Đã đọc'
              : 'Chưa đọc'
            : row.readAt
              ? 'Read'
              : 'Unread',
      },
      {
        key: 'createdAt',
        header: { vi: 'Thời gian', en: 'Time' },
        value: (row) => instant(row.createdAt),
      },
      {
        key: 'readAt',
        header: { vi: 'Đọc lúc', en: 'Read at' },
        value: (row) => instant(row.readAt),
      },
    ],
  },
  {
    type: 'dashboard-projects',
    service: 'w-dashboard',
    pattern: 'dashboard.projects.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: ['widgets'],
    paginated: true,
    columns: [
      { key: 'key', header: { vi: 'Mã', en: 'Key' }, value: (row) => str(row.key) },
      {
        key: 'projectName',
        header: { vi: 'Tên dự án', en: 'Project name' },
        value: (row) => str(row.projectName),
      },
      {
        key: 'status',
        header: { vi: 'Trạng thái', en: 'Status' },
        value: (row, ctx) => label(PROJECT_STATUS, row.status, ctx.locale),
      },
      {
        key: 'tasksTodo',
        header: { vi: 'Cần làm', en: 'To do' },
        value: (row) => num(row.taskCounts?.todo),
      },
      {
        key: 'tasksInProgress',
        header: { vi: 'Đang làm', en: 'In progress' },
        value: (row) => num(row.taskCounts?.in_progress),
      },
      {
        key: 'tasksInReview',
        header: { vi: 'Chờ duyệt', en: 'In review' },
        value: (row) => num(row.taskCounts?.in_review),
      },
      {
        key: 'tasksDone',
        header: { vi: 'Hoàn thành', en: 'Done' },
        value: (row) => num(row.taskCounts?.done),
      },
      {
        key: 'budgetHours',
        header: { vi: 'Ngân sách giờ', en: 'Hours budget' },
        value: (row) => minutesToHours(row.budget?.budgetMinutes),
      },
      {
        key: 'consumedHours',
        header: { vi: 'Đã dùng (giờ)', en: 'Used (hours)' },
        value: (row) => minutesToHours(row.budget?.consumedMinutes),
      },
      {
        key: 'reservedHours',
        header: { vi: 'Đang giữ (giờ)', en: 'Reserved (hours)' },
        value: (row) => minutesToHours(row.budget?.reservedMinutes),
      },
      {
        key: 'budgetLevel',
        header: { vi: 'Mức ngân sách', en: 'Budget status' },
        value: (row, ctx) => label(BUDGET_LEVEL, row.budget?.level, ctx.locale),
      },
      {
        key: 'weeksNeedingAction',
        header: { vi: 'Tuần cần xử lý', en: 'Weeks needing attention' },
        value: (row) =>
          Array.isArray(row.weeksNeedingAction) ? row.weeksNeedingAction.length : 0,
      },
      {
        key: 'submitReady',
        header: { vi: 'Đủ điều kiện nộp', en: 'Ready to submit' },
        value: (row) => bool(row.submitReady),
      },
      {
        key: 'readinessReasons',
        header: { vi: 'Điều kiện cản trở', en: 'Blocking reasons' },
        value: (row, ctx) =>
          Array.isArray(row.readinessReasons) && row.readinessReasons.length > 0
            ? row.readinessReasons
                .map((reason: string) => label(READINESS_REASON, reason, ctx.locale) ?? reason)
                .join('; ')
            : null,
      },
    ],
  },
];
