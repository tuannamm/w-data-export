import type { ExportColumn, ExportDefinition } from '../model';
import {
  bool,
  instant,
  label,
  MEMBER_ROLE,
  minutesToHours,
  num,
  PROJECT_STATUS,
  str,
  TASK_PRIORITY,
  TASK_STATUS,
  taskCustomFieldColumns,
  TIMESHEET_STATUS,
  TYPE_COLOR,
} from './helpers';

const RESOURCE_SERVICE = 'w-resource-management';

const taskColumns = (includeProject: boolean): ExportColumn[] => [
  { key: 'key', header: { vi: 'Mã', en: 'Key' }, value: (row) => str(row.key) },
  ...(includeProject
    ? [
        {
          key: 'projectName',
          header: { vi: 'Dự án', en: 'Project' },
          value: (row: any, ctx: { projectName: (id: string | null) => string }) =>
            str(row.projectName) ?? (ctx.projectName(str(row.projectId)) || null),
        },
      ]
    : []),
  { key: 'title', header: { vi: 'Tiêu đề', en: 'Title' }, value: (row) => str(row.title) },
  {
    key: 'type',
    header: { vi: 'Loại', en: 'Type' },
    value: (row) => str(row.type?.name),
  },
  {
    key: 'status',
    header: { vi: 'Trạng thái', en: 'Status' },
    value: (row, ctx) => label(TASK_STATUS, row.status, ctx.locale),
  },
  {
    key: 'priority',
    header: { vi: 'Ưu tiên', en: 'Priority' },
    value: (row, ctx) => label(TASK_PRIORITY, row.priority, ctx.locale),
  },
  {
    key: 'assignee',
    header: { vi: 'Người thực hiện', en: 'Assignee' },
    value: (row, ctx) =>
      str(row.assigneeName) ?? (row.assigneeId ? ctx.userName(row.assigneeId) || null : null),
  },
  {
    key: 'dueDate',
    header: { vi: 'Hạn hoàn thành', en: 'Due date' },
    value: (row) => str(row.dueDate),
  },
  {
    key: 'approvalPending',
    header: { vi: 'Đang chờ phê duyệt', en: 'Awaiting approval' },
    value: (row) => bool(row.approval?.pending ?? false),
  },
  {
    key: 'createdAt',
    header: { vi: 'Ngày tạo', en: 'Created' },
    value: (row) => instant(row.createdAt),
  },
  {
    key: 'updatedAt',
    header: { vi: 'Cập nhật', en: 'Updated' },
    value: (row) => instant(row.updatedAt),
  },
];

const timeEntryColumns = (mode: 'mine' | 'project'): ExportColumn[] => [
  {
    key: 'workDate',
    header: { vi: 'Ngày', en: 'Date' },
    value: (row) => str(row.workDate),
  },
  ...(mode === 'mine'
    ? [
        {
          key: 'project',
          header: { vi: 'Dự án', en: 'Project' },
          value: (row: any, ctx: { projectName: (id: string | null) => string }) =>
            ctx.projectName(str(row.projectId)) || null,
        },
      ]
    : [
        {
          key: 'member',
          header: { vi: 'Thành viên', en: 'Member' },
          value: (row: any, ctx: { userName: (id: string | null) => string }) =>
            ctx.userName(str(row.userId)) || null,
        },
      ]),
  {
    key: 'taskId',
    header: { vi: 'Mã công việc', en: 'Task ID' },
    value: (row) => str(row.taskId),
  },
  {
    key: 'durationHours',
    header: { vi: 'Thời lượng (giờ)', en: 'Duration (hours)' },
    value: (row) => minutesToHours(row.durationMinutes),
  },
  {
    key: 'billable',
    header: { vi: 'Tính phí', en: 'Billable' },
    value: (row) => bool(row.billable),
  },
  {
    key: 'note',
    header: { vi: 'Ghi chú', en: 'Note' },
    value: (row) => str(row.note),
  },
  {
    key: 'approved',
    header: { vi: 'Đã duyệt', en: 'Approved' },
    value: (row) => Boolean(row.approval),
  },
  {
    key: 'createdAt',
    header: { vi: 'Ngày tạo', en: 'Created' },
    value: (row) => instant(row.createdAt),
  },
];

const typeCatalogColumns = (includeFieldCount: boolean): ExportColumn[] => [
  { key: 'code', header: { vi: 'Mã', en: 'Code' }, value: (row) => str(row.code) },
  { key: 'name', header: { vi: 'Tên', en: 'Name' }, value: (row) => str(row.name) },
  {
    key: 'description',
    header: { vi: 'Mô tả', en: 'Description' },
    value: (row) => str(row.description),
  },
  {
    key: 'color',
    header: { vi: 'Màu', en: 'Color' },
    value: (row, ctx) => label(TYPE_COLOR, row.color, ctx.locale),
  },
  {
    key: 'icon',
    header: { vi: 'Biểu tượng', en: 'Icon' },
    value: (row) => str(row.icon),
  },
  {
    key: 'active',
    header: { vi: 'Trạng thái', en: 'Status' },
    value: (row, ctx) =>
      typeof row.active === 'boolean'
        ? ctx.locale === 'vi'
          ? row.active
            ? 'Đang dùng'
            : 'Ngừng dùng'
          : row.active
            ? 'Active'
            : 'Inactive'
        : null,
  },
  ...(includeFieldCount
    ? [
        {
          key: 'fieldCount',
          header: { vi: 'Số trường', en: 'Fields' },
          value: (row: any) => (Array.isArray(row.fields) ? row.fields.length : 0),
        },
      ]
    : []),
];

export const RESOURCE_EXPORTS: ExportDefinition[] = [
  {
    type: 'projects',
    service: RESOURCE_SERVICE,
    pattern: 'resource.projects.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: ['status', 'search', 'typeId', 'sort', 'order'],
    paginated: true,
    lookups: ['users'],
    columns: [
      { key: 'key', header: { vi: 'Mã', en: 'Key' }, value: (row) => str(row.key) },
      { key: 'name', header: { vi: 'Tên dự án', en: 'Project name' }, value: (row) => str(row.name) },
      { key: 'type', header: { vi: 'Loại', en: 'Type' }, value: (row) => str(row.type?.name) },
      {
        key: 'status',
        header: { vi: 'Trạng thái', en: 'Status' },
        value: (row, ctx) => label(PROJECT_STATUS, row.status, ctx.locale),
      },
      {
        key: 'manager',
        header: { vi: 'Quản lý', en: 'Manager' },
        value: (row, ctx) =>
          str(row.managerName) ?? (row.managerId ? ctx.userName(row.managerId) || null : null),
      },
      {
        key: 'myRole',
        header: { vi: 'Vai trò', en: 'Role' },
        value: (row, ctx) => label(MEMBER_ROLE, row.myRole, ctx.locale),
      },
      {
        key: 'memberCount',
        header: { vi: 'Thành viên', en: 'Members' },
        value: (row) => num(row.memberCount),
      },
      {
        key: 'budgetHours',
        header: { vi: 'Ngân sách giờ', en: 'Hours budget' },
        value: (row) => minutesToHours(row.budgetMinutes),
      },
      {
        key: 'consumedHours',
        header: { vi: 'Đã sử dụng (giờ)', en: 'Used (hours)' },
        value: (row) => minutesToHours(row.consumedMinutes),
      },
      {
        key: 'reservedHours',
        header: { vi: 'Đang giữ chỗ (giờ)', en: 'Reserved (hours)' },
        value: (row) => minutesToHours(row.reservedMinutes),
      },
      {
        key: 'tasksDone',
        header: { vi: 'Hoàn thành', en: 'Done' },
        value: (row) => num(row.taskCounts?.done),
      },
      {
        key: 'tasksTotal',
        header: { vi: 'Tổng công việc', en: 'Total tasks' },
        value: (row) => {
          const c = row.taskCounts;
          if (!c || typeof c !== 'object') return null;
          return (c.todo ?? 0) + (c.in_progress ?? 0) + (c.in_review ?? 0) + (c.done ?? 0);
        },
      },
      {
        key: 'submittedBy',
        header: { vi: 'Người nộp', en: 'Submitted by' },
        value: (row, ctx) => (row.submittedBy ? ctx.userName(row.submittedBy) || null : null),
      },
      {
        key: 'submittedAt',
        header: { vi: 'Thời gian nộp', en: 'Submitted at' },
        value: (row) => instant(row.submittedAt),
      },
      {
        key: 'createdAt',
        header: { vi: 'Ngày tạo', en: 'Created' },
        value: (row) => instant(row.createdAt),
      },
    ],
  },
  {
    type: 'project-tasks',
    service: RESOURCE_SERVICE,
    pattern: 'resource.tasks.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: ['projectId'],
    filters: ['status', 'assigneeId', 'priority', 'search', 'typeId', 'sort', 'order'],
    paginated: true,
    lookups: ['users'],
    columns: taskColumns(false),
    customFields: true,
    dynamicColumns: taskCustomFieldColumns,
  },
  {
    type: 'my-tasks',
    service: RESOURCE_SERVICE,
    pattern: 'resource.tasks.listMine',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: ['status', 'typeId', 'sort', 'order'],
    paginated: true,
    lookups: ['users', 'projects'],
    columns: taskColumns(true),
    customFields: true,
    dynamicColumns: taskCustomFieldColumns,
  },
  {
    type: 'project-members',
    service: RESOURCE_SERVICE,
    pattern: 'resource.projects.members.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: ['projectId'],
    filters: [],
    paginated: false,
    lookups: ['users'],
    columns: [
      {
        key: 'user',
        header: { vi: 'Người dùng', en: 'User' },
        value: (row, ctx) => ctx.userName(str(row.userId)) || null,
      },
      {
        key: 'role',
        header: { vi: 'Vai trò', en: 'Role' },
        value: (row, ctx) => label(MEMBER_ROLE, row.role, ctx.locale),
      },
      {
        key: 'addedBy',
        header: { vi: 'Thêm bởi', en: 'Added by' },
        value: (row, ctx) => ctx.userName(str(row.addedBy)) || null,
      },
      {
        key: 'addedAt',
        header: { vi: 'Ngày thêm', en: 'Date added' },
        value: (row) => instant(row.addedAt),
      },
    ],
  },
  {
    type: 'my-time-entries',
    service: RESOURCE_SERVICE,
    pattern: 'resource.timeEntries.listMine',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: ['from', 'to', 'sort', 'order'],
    paginated: true,
    lookups: ['projects'],
    columns: timeEntryColumns('mine'),
  },
  {
    type: 'project-time-entries',
    service: RESOURCE_SERVICE,
    pattern: 'resource.timeEntries.listByProject',
    requiredPermissions: [],
    forwardPermissions: true,
    params: ['projectId'],
    filters: ['from', 'to', 'userId', 'sort', 'order'],
    paginated: true,
    lookups: ['users'],
    columns: timeEntryColumns('project'),
  },
  {
    type: 'project-timesheets',
    service: RESOURCE_SERVICE,
    pattern: 'resource.timesheets.listByProject',
    requiredPermissions: [],
    forwardPermissions: true,
    params: ['projectId'],
    filters: ['status', 'weekStart', 'sort', 'order'],
    paginated: true,
    lookups: ['users'],
    columns: [
      { key: 'weekStart', header: { vi: 'Từ ngày', en: 'Week start' }, value: (row) => str(row.weekStart) },
      { key: 'weekEnd', header: { vi: 'Đến ngày', en: 'Week end' }, value: (row) => str(row.weekEnd) },
      {
        key: 'status',
        header: { vi: 'Trạng thái', en: 'Status' },
        value: (row, ctx) => label(TIMESHEET_STATUS, row.status, ctx.locale),
      },
      {
        key: 'totalHours',
        header: { vi: 'Tổng (giờ)', en: 'Total (hours)' },
        value: (row) => minutesToHours(row.totalMinutes),
      },
      {
        key: 'submittedBy',
        header: { vi: 'Người gửi', en: 'Submitted by' },
        value: (row, ctx) => (row.submittedBy ? ctx.userName(row.submittedBy) || null : null),
      },
      {
        key: 'submittedAt',
        header: { vi: 'Ngày gửi', en: 'Submitted' },
        value: (row) => instant(row.submittedAt),
      },
      {
        key: 'reviewedBy',
        header: { vi: 'Người duyệt', en: 'Reviewed by' },
        value: (row, ctx) => (row.reviewedBy ? ctx.userName(row.reviewedBy) || null : null),
      },
      {
        key: 'reviewedAt',
        header: { vi: 'Thời gian duyệt', en: 'Reviewed at' },
        value: (row) => instant(row.reviewedAt),
      },
      {
        key: 'reviewNote',
        header: { vi: 'Ghi chú', en: 'Note' },
        value: (row) => str(row.reviewNote),
      },
    ],
  },
  {
    type: 'project-types',
    service: RESOURCE_SERVICE,
    pattern: 'resource.projectTypes.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: [],
    paginated: false,
    columns: typeCatalogColumns(false),
  },
  {
    type: 'task-types',
    service: RESOURCE_SERVICE,
    pattern: 'resource.taskTypes.list',
    requiredPermissions: [],
    forwardPermissions: true,
    params: [],
    filters: [],
    paginated: false,
    columns: typeCatalogColumns(true),
  },
];
