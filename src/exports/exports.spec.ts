import type { ExportDefinition, RowContext } from '../model';
import { EXPORT_DEFINITIONS } from './index';

const USERS: Record<string, string> = {
  'dx-pm-1': 'Nguyen Van PM',
  'dx-mem-1': 'Tran Thi Member',
  'dx-admin-1': 'Le Admin',
  'dx-sm-1': 'Pham Senior Manager',
};

const PROJECTS: Record<string, string> = {
  'dx-proj-1': 'Core Platform',
  'dx-proj-2': 'Billing Engine',
};

function makeCtx(locale: 'vi' | 'en'): RowContext {
  return {
    locale,
    userName: (id) => (id ? (USERS[id] ?? id) : ''),
    projectName: (id) => (id ? (PROJECTS[id] ?? id) : ''),
  };
}

function mapRow(def: ExportDefinition, row: unknown, locale: 'vi' | 'en') {
  const ctx = makeCtx(locale);
  return Object.fromEntries(def.columns.map((col) => [col.key, col.value(row, ctx)]));
}

async function* toAsyncIterable<T>(items: T[]): AsyncIterable<T> {
  for (const item of items) yield item;
}

describe('EXPORT_DEFINITIONS registry', () => {
  const expectedTypes: Array<{
    type: string;
    service: string;
    pattern: string;
    requiredPermissions: string[];
    forwardPermissions: boolean;
    params: string[];
    paginated: boolean;
  }> = [
    {
      type: 'projects',
      service: 'w-resource-management',
      pattern: 'resource.projects.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'project-tasks',
      service: 'w-resource-management',
      pattern: 'resource.tasks.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: ['projectId'],
      paginated: true,
    },
    {
      type: 'my-tasks',
      service: 'w-resource-management',
      pattern: 'resource.tasks.listMine',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'project-members',
      service: 'w-resource-management',
      pattern: 'resource.projects.members.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: ['projectId'],
      paginated: false,
    },
    {
      type: 'my-time-entries',
      service: 'w-resource-management',
      pattern: 'resource.timeEntries.listMine',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'project-time-entries',
      service: 'w-resource-management',
      pattern: 'resource.timeEntries.listByProject',
      requiredPermissions: [],
      forwardPermissions: true,
      params: ['projectId'],
      paginated: true,
    },
    {
      type: 'project-timesheets',
      service: 'w-resource-management',
      pattern: 'resource.timesheets.listByProject',
      requiredPermissions: [],
      forwardPermissions: true,
      params: ['projectId'],
      paginated: true,
    },
    {
      type: 'project-types',
      service: 'w-resource-management',
      pattern: 'resource.projectTypes.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: false,
    },
    {
      type: 'task-types',
      service: 'w-resource-management',
      pattern: 'resource.taskTypes.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: false,
    },
    {
      type: 'activities',
      service: 'w-activity-log',
      pattern: 'activity.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'project-activities',
      service: 'w-resource-management',
      pattern: 'projects.activities.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: ['projectId'],
      paginated: true,
    },
    {
      type: 'approvals-inbox',
      service: 'w-manage-approval',
      pattern: 'approval.inbox.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'my-approvals',
      service: 'w-manage-approval',
      pattern: 'approval.mine.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'approvals-all',
      service: 'w-manage-approval',
      pattern: 'approval.list',
      requiredPermissions: ['approvals:read-all'],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
    {
      type: 'users',
      service: 'w-identity',
      pattern: 'identity.users.list',
      requiredPermissions: ['users:read'],
      forwardPermissions: false,
      params: [],
      paginated: true,
    },
    {
      type: 'directory-users',
      service: 'w-identity',
      pattern: 'identity.directory.list',
      requiredPermissions: [],
      forwardPermissions: false,
      params: [],
      paginated: true,
    },
    {
      type: 'roles',
      service: 'w-authorization',
      pattern: 'authorization.roles.list',
      requiredPermissions: ['roles:read'],
      forwardPermissions: false,
      params: [],
      paginated: false,
    },
    {
      type: 'role-users',
      service: 'w-authorization',
      pattern: 'authorization.roles.listUsers',
      requiredPermissions: ['roles:read'],
      forwardPermissions: false,
      params: ['key'],
      paginated: true,
    },
    {
      type: 'permissions',
      service: 'w-authorization',
      pattern: 'authorization.permissions.list',
      requiredPermissions: ['permissions:read'],
      forwardPermissions: false,
      params: [],
      paginated: false,
    },
    {
      type: 'notifications',
      service: 'w-notification',
      pattern: 'notification.list',
      requiredPermissions: [],
      forwardPermissions: false,
      params: [],
      paginated: true,
    },
    {
      type: 'dashboard-projects',
      service: 'w-dashboard',
      pattern: 'dashboard.projects.list',
      requiredPermissions: [],
      forwardPermissions: true,
      params: [],
      paginated: true,
    },
  ];

  it('registers all 21 contract export types with exact permissions and routing metadata', () => {
    expect(EXPORT_DEFINITIONS.size).toBe(21);
    for (const expected of expectedTypes) {
      const def = EXPORT_DEFINITIONS.get(expected.type);
      expect(def).toBeDefined();
      expect(def).toMatchObject(expected);
      expect(def!.columns.length).toBeGreaterThan(0);
      for (const col of def!.columns) {
        expect(col.header.vi.trim().length).toBeGreaterThan(0);
        expect(col.header.en.trim().length).toBeGreaterThan(0);
        expect(col.key).not.toMatch(/^(version|sourceVersion|approversRevision|lockSeq)$/);
      }
    }
  });
});

describe('resource export mappers', () => {
  it('maps projects with hours conversion, status/role labels, and user lookup fallback', () => {
    const def = EXPORT_DEFINITIONS.get('projects')!;
    const row = {
      id: 'dx-proj-1',
      name: 'Core Platform',
      key: 'PRJ',
      status: 'submitted',
      type: { id: 'dx-pt-1', code: 'INT', name: 'Internal', color: 'brand', icon: 'folder', active: true },
      managerId: 'dx-pm-1',
      managerName: null,
      memberCount: 3,
      taskCounts: { todo: 2, in_progress: 1, in_review: 1, done: 3 },
      budgetMinutes: 600,
      consumedMinutes: 150,
      reservedMinutes: 45,
      submittedBy: 'dx-pm-1',
      submittedAt: '2026-12-06T12:00:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
      myRole: 'manager',
    };

    expect(mapRow(def, row, 'vi')).toEqual({
      key: 'PRJ',
      name: 'Core Platform',
      type: 'Internal',
      status: 'Chờ duyệt',
      manager: 'Nguyen Van PM',
      myRole: 'Quản lý',
      memberCount: 3,
      budgetHours: 10,
      consumedHours: 2.5,
      reservedHours: 0.75,
      tasksDone: 3,
      tasksTotal: 7,
      submittedBy: 'Nguyen Van PM',
      submittedAt: new Date('2026-12-06T12:00:00.000Z'),
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(mapRow(def, row, 'en')).toMatchObject({
      status: 'Pending review',
      myRole: 'Manager',
    });
  });

  it('maps project-tasks and generates sorted dynamic columns for customFields', async () => {
    const def = EXPORT_DEFINITIONS.get('project-tasks')!;
    const row1 = {
      id: 'dx-task-1',
      projectId: 'dx-proj-1',
      projectKey: 'PRJ',
      projectName: 'Core Platform',
      key: 'PRJ-7',
      number: 7,
      title: 'Implement read model',
      type: { id: 'dx-tt-1', code: 'FEAT', name: 'Feature', color: 'ok', icon: 'check-square', active: true },
      status: 'in_review',
      priority: 'high',
      dueDate: '2026-12-15',
      assigneeId: 'dx-mem-1',
      assigneeName: null,
      approval: { pending: true, approverIds: ['dx-pm-1'] },
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-06T12:00:00.000Z',
      customFields: { severity: 'high', tags: ['backend', 'api'] },
    };
    const row2 = {
      ...row1,
      id: 'dx-task-2',
      key: 'PRJ-8',
      assigneeId: null,
      approval: null,
      customFields: { env: 'prod', flag: true },
    };

    expect(mapRow(def, row1, 'vi')).toEqual({
      key: 'PRJ-7',
      title: 'Implement read model',
      type: 'Feature',
      status: 'Chờ duyệt',
      priority: 'Cao',
      assignee: 'Tran Thi Member',
      dueDate: '2026-12-15',
      approvalPending: true,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
      updatedAt: new Date('2026-12-06T12:00:00.000Z'),
    });
    expect(mapRow(def, row1, 'en')).toMatchObject({
      status: 'In review',
      priority: 'High',
    });

    const dynamicCols = await def.dynamicColumns!(toAsyncIterable([row1, row2]));
    expect(dynamicCols.map((c) => c.header.en)).toEqual(['env', 'flag', 'severity', 'tags']);
    const ctx = makeCtx('en');
    expect(dynamicCols.map((c) => c.value(row1, ctx))).toEqual([null, null, 'high', 'backend, api']);
    expect(dynamicCols.map((c) => c.value(row2, ctx))).toEqual(['prod', true, null, null]);
  });

  it('maps my-tasks with project column and dynamic customFields', async () => {
    const def = EXPORT_DEFINITIONS.get('my-tasks')!;
    const row = {
      id: 'dx-task-3',
      projectId: 'dx-proj-2',
      projectKey: 'BIL',
      projectName: null,
      key: 'BIL-1',
      number: 1,
      title: 'Verify invoice totals',
      type: null,
      status: 'in_progress',
      priority: 'urgent',
      dueDate: null,
      assigneeId: 'dx-mem-1',
      assigneeName: 'Member One',
      approval: null,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      customFields: { customer: 'Acme' },
    };

    expect(mapRow(def, row, 'vi')).toMatchObject({
      key: 'BIL-1',
      projectName: 'Billing Engine',
      status: 'Đang làm',
      priority: 'Khẩn cấp',
      assignee: 'Member One',
      approvalPending: false,
    });
    expect(mapRow(def, row, 'en')).toMatchObject({
      status: 'In progress',
      priority: 'Urgent',
    });
    const dynamicCols = await def.dynamicColumns!(toAsyncIterable([row]));
    expect(dynamicCols).toHaveLength(1);
    expect(dynamicCols[0].value(row, makeCtx('vi'))).toBe('Acme');
  });

  it('maps project-members with user lookups and role labels', () => {
    const def = EXPORT_DEFINITIONS.get('project-members')!;
    const row = {
      userId: 'dx-mem-1',
      role: 'member',
      addedBy: 'dx-pm-1',
      addedAt: '2026-12-01T00:00:00.000Z',
    };
    expect(mapRow(def, row, 'vi')).toEqual({
      user: 'Tran Thi Member',
      role: 'Thành viên',
      addedBy: 'Nguyen Van PM',
      addedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(mapRow(def, row, 'en')).toMatchObject({ role: 'Member' });
  });

  it('maps my-time-entries and project-time-entries', () => {
    const entry = {
      id: 'dx-entry-1',
      userId: 'dx-mem-1',
      projectId: 'dx-proj-1',
      taskId: 'dx-task-1',
      workDate: '2026-11-30',
      durationMinutes: 90,
      note: 'API integration',
      billable: true,
      approval: { timesheetId: 'dx-ts-1', approvedAt: '2026-12-05T09:00:00.000Z', approvedBy: 'dx-sm-1' },
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: '2026-11-30T10:00:00.000Z',
    };

    expect(mapRow(EXPORT_DEFINITIONS.get('my-time-entries')!, entry, 'en')).toEqual({
      workDate: '2026-11-30',
      project: 'Core Platform',
      taskId: 'dx-task-1',
      durationHours: 1.5,
      billable: true,
      note: 'API integration',
      approved: true,
      createdAt: new Date('2026-11-30T10:00:00.000Z'),
    });

    expect(mapRow(EXPORT_DEFINITIONS.get('project-time-entries')!, { ...entry, approval: null }, 'vi')).toEqual({
      workDate: '2026-11-30',
      member: 'Tran Thi Member',
      taskId: 'dx-task-1',
      durationHours: 1.5,
      billable: true,
      note: 'API integration',
      approved: false,
      createdAt: new Date('2026-11-30T10:00:00.000Z'),
    });
  });

  it('maps project-timesheets with status labels and user lookups', () => {
    const def = EXPORT_DEFINITIONS.get('project-timesheets')!;
    const row = {
      id: 'dx-ts-1',
      projectId: 'dx-proj-1',
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
      status: 'rejected',
      totalMinutes: 480,
      submittedBy: 'dx-pm-1',
      submittedAt: '2026-12-07T08:00:00.000Z',
      reviewedBy: 'dx-sm-1',
      reviewedAt: '2026-12-07T10:30:00.000Z',
      reviewNote: 'Adjust Tuesday hours',
      version: 2,
    };

    expect(mapRow(def, row, 'vi')).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
      status: 'Từ chối',
      totalHours: 8,
      submittedBy: 'Nguyen Van PM',
      submittedAt: new Date('2026-12-07T08:00:00.000Z'),
      reviewedBy: 'Pham Senior Manager',
      reviewedAt: new Date('2026-12-07T10:30:00.000Z'),
      reviewNote: 'Adjust Tuesday hours',
    });
    expect(mapRow(def, row, 'en')).toMatchObject({ status: 'Rejected' });
  });

  it('maps project-types and task-types', () => {
    const projectType = {
      id: 'dx-pt-1',
      code: 'CLIENT',
      name: 'Client Delivery',
      description: 'External client work',
      color: 'brand',
      icon: 'folder',
      active: true,
      version: 1,
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('project-types')!, projectType, 'vi')).toEqual({
      code: 'CLIENT',
      name: 'Client Delivery',
      description: 'External client work',
      color: 'Xanh dương',
      icon: 'folder',
      active: 'Đang dùng',
    });
    expect(mapRow(EXPORT_DEFINITIONS.get('project-types')!, { ...projectType, active: false }, 'en')).toMatchObject({
      color: 'Blue',
      active: 'Inactive',
    });

    const taskType = {
      ...projectType,
      code: 'BUG',
      name: 'Bug',
      color: 'err',
      fields: [{ key: 'severity' }, { key: 'env' }],
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('task-types')!, taskType, 'en')).toEqual({
      code: 'BUG',
      name: 'Bug',
      description: 'External client work',
      color: 'Red',
      icon: 'folder',
      active: 'Active',
      fieldCount: 2,
    });
  });
});

describe('platform export mappers', () => {
  it('maps activities and project-activities with localized type and action labels', () => {
    const row = {
      id: 'dx-act-1',
      kind: 'defined',
      type: 'task',
      action: 'status_changed',
      version: 1,
      source: 'w-resource-management',
      occurredAt: '2026-12-08T09:00:00.000Z',
      receivedAt: '2026-12-08T09:00:01.000Z',
      correlationId: 'dx-corr-1',
      actor: { type: 'user', id: 'dx-pm-1', label: null },
      target: { type: 'task', id: 'dx-task-1', label: 'PRJ-7' },
      scope: { projectId: 'dx-proj-1', label: 'Core Platform' },
    };

    expect(mapRow(EXPORT_DEFINITIONS.get('activities')!, row, 'vi')).toEqual({
      occurredAt: new Date('2026-12-08T09:00:00.000Z'),
      actor: 'Nguyen Van PM',
      type: 'Công việc',
      action: 'đã đổi trạng thái công việc',
      target: 'PRJ-7',
      project: 'Core Platform',
    });
    expect(mapRow(EXPORT_DEFINITIONS.get('project-activities')!, row, 'en')).toEqual({
      occurredAt: new Date('2026-12-08T09:00:00.000Z'),
      actor: 'Nguyen Van PM',
      type: 'Task',
      action: 'changed task status',
      target: 'PRJ-7',
    });
  });

  it('maps approvals-inbox, my-approvals, and approvals-all', () => {
    const row = {
      id: 'dx-req-1',
      subject: { type: 'timesheet', id: 'dx-ts-1', label: 'Week 49' },
      scope: { projectId: 'dx-proj-1', label: 'Core Platform' },
      requestedBy: { type: 'user', id: 'dx-pm-1' },
      sourceEventId: 'dx-evt-1',
      source: 'w-resource-management',
      approvers: ['dx-sm-1'],
      approversRevision: 3,
      status: 'approved',
      decision: {
        by: 'dx-sm-1',
        at: '2026-12-08T10:10:00.000Z',
        note: 'Looks good',
        auto: false,
      },
      createdAt: '2026-12-08T09:00:00.000Z',
      updatedAt: '2026-12-08T10:10:00.000Z',
      version: 1,
    };

    for (const type of ['approvals-inbox', 'my-approvals', 'approvals-all']) {
      expect(mapRow(EXPORT_DEFINITIONS.get(type)!, row, 'vi')).toEqual({
        subjectType: 'Bảng chấm công',
        subjectLabel: 'Week 49',
        project: 'Core Platform',
        status: 'Đã duyệt',
        requestedBy: 'Nguyen Van PM',
        createdAt: new Date('2026-12-08T09:00:00.000Z'),
        decidedBy: 'Pham Senior Manager',
        decidedAt: new Date('2026-12-08T10:10:00.000Z'),
        decisionNote: 'Looks good',
      });
    }
    expect(
      mapRow(EXPORT_DEFINITIONS.get('approvals-all')!, { ...row, decision: { ...row.decision, auto: true } }, 'en'),
    ).toMatchObject({
      subjectType: 'Timesheet',
      status: 'Approved',
      decidedBy: 'System',
    });
  });

  it('maps users and directory-users', () => {
    const user = {
      userId: 'dx-u-1',
      username: 'ann.lee',
      email: 'ann@example.com',
      firstName: 'Ann',
      lastName: 'Lee',
      enabled: true,
      emailVerified: false,
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('users')!, user, 'vi')).toEqual({
      username: 'ann.lee',
      email: 'ann@example.com',
      firstName: 'Ann',
      lastName: 'Lee',
      enabled: 'Đang hoạt động',
      emailVerified: false,
    });
    expect(mapRow(EXPORT_DEFINITIONS.get('users')!, { ...user, enabled: false }, 'en')).toMatchObject({
      enabled: 'Disabled',
    });

    const directoryUser = {
      userId: 'dx-u-1',
      username: 'ann.lee',
      displayName: 'Ann Lee',
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('directory-users')!, directoryUser, 'en')).toEqual({
      username: 'ann.lee',
      displayName: 'Ann Lee',
    });
  });

  it('maps roles, role-users, and permissions', () => {
    const role = {
      key: 'qa-lead',
      name: 'QA Lead',
      description: 'Leads QA',
      kind: 'custom',
      permissionKeys: ['users:read', 'roles:read'],
      userCount: 4,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('roles')!, role, 'vi')).toEqual({
      key: 'qa-lead',
      name: 'QA Lead',
      kind: 'Tuỳ chỉnh',
      description: 'Leads QA',
      userCount: 4,
      permissions: 'users:read, roles:read',
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(mapRow(EXPORT_DEFINITIONS.get('roles')!, role, 'en')).toMatchObject({ kind: 'Custom' });

    const roleUser = {
      userId: 'dx-mem-1',
      assignedBy: 'dx-admin-1',
      assignedAt: '2026-12-03T04:00:00.000Z',
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('role-users')!, roleUser, 'en')).toEqual({
      user: 'Tran Thi Member',
      assignedBy: 'Le Admin',
      assignedAt: new Date('2026-12-03T04:00:00.000Z'),
    });

    const permission = {
      key: 'users:read',
      description: 'List and view user accounts',
    };
    expect(mapRow(EXPORT_DEFINITIONS.get('permissions')!, permission, 'en')).toEqual({
      key: 'users:read',
      description: 'List and view user accounts',
    });
  });

  it('maps notifications using locale-specific content when available', () => {
    const def = EXPORT_DEFINITIONS.get('notifications')!;
    const row = {
      id: 'dx-notif-1',
      userId: 'dx-mem-1',
      template: 'task.assigned',
      title: 'Fallback title',
      body: 'Fallback body',
      content: {
        vi: { title: 'Được giao công việc', body: 'Bạn được giao PRJ-7' },
        en: { title: 'Task assigned', body: 'You were assigned PRJ-7' },
      },
      params: { key: 'PRJ-7' },
      source: 'w-resource-management',
      sourceEventId: 'dx-evt-2',
      createdAt: '2026-12-08T08:00:00.000Z',
      readAt: null,
    };

    expect(mapRow(def, row, 'vi')).toEqual({
      title: 'Được giao công việc',
      body: 'Bạn được giao PRJ-7',
      status: 'Chưa đọc',
      createdAt: new Date('2026-12-08T08:00:00.000Z'),
      readAt: null,
    });
    expect(mapRow(def, { ...row, readAt: '2026-12-08T09:00:00.000Z' }, 'en')).toEqual({
      title: 'Task assigned',
      body: 'You were assigned PRJ-7',
      status: 'Read',
      createdAt: new Date('2026-12-08T08:00:00.000Z'),
      readAt: new Date('2026-12-08T09:00:00.000Z'),
    });
  });

  it('maps dashboard-projects with task counts, budget level, and readiness reasons', () => {
    const def = EXPORT_DEFINITIONS.get('dashboard-projects')!;
    const row = {
      projectId: 'dx-proj-1',
      projectName: 'Core Platform',
      key: 'PRJ',
      status: 'active',
      taskCounts: { todo: 1, in_progress: 2, in_review: 0, done: 5 },
      budget: {
        budgetMinutes: 600,
        consumedMinutes: 510,
        reservedMinutes: 30,
        remainingMinutes: 60,
        usageRatio: 0.9,
        level: 'warn',
      },
      weeksNeedingAction: [{ weekStart: '2026-12-07', status: 'draft' }],
      submitReady: false,
      readinessReasons: ['TASK_NOT_DONE', 'WEEK_NOT_APPROVED'],
    };

    expect(mapRow(def, row, 'vi')).toEqual({
      key: 'PRJ',
      projectName: 'Core Platform',
      status: 'Đang hoạt động',
      tasksTodo: 1,
      tasksInProgress: 2,
      tasksInReview: 0,
      tasksDone: 5,
      budgetHours: 10,
      consumedHours: 8.5,
      reservedHours: 0.5,
      budgetLevel: 'Sắp vượt ngân sách',
      weeksNeedingAction: 1,
      submitReady: false,
      readinessReasons: 'Còn công việc chưa hoàn thành; Còn tuần chấm công chưa được duyệt',
    });
    expect(mapRow(def, row, 'en')).toMatchObject({
      status: 'Active',
      budgetLevel: 'Approaching budget',
      readinessReasons: 'Some tasks are incomplete; Some timesheet weeks are not approved',
    });
  });
});
