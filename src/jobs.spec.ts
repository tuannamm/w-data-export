import { EXPORT_DEFINITIONS } from './exports';
import { Jobs, claim, checkLimit } from './jobs';
import { failureCode } from './model';
import {
  ServiceRpcError,
  ServiceRpcRemoteError,
} from '@org/service-discovery-client';
test('only queued or stale running jobs can be claimed', () => {
  expect(claim('dx-id')).toEqual({
    _id: 'dx-id',
    $or: [
      { status: 'queued' },
      { status: 'running', startedAt: { $lte: expect.any(Date) } },
    ],
  });
  expect(claim('dx-id').$or[1].startedAt!.$lte.getTime()).toBeLessThan(
    Date.now(),
  );
});
test('three active jobs block creation', () => {
  checkLimit(2);
  expect(() => checkLimit(3)).toThrow('EXPORT_LIMIT_REACHED');
});
test.each([
  [new ServiceRpcRemoteError(503, 'DOWN', 'dx-secret'), 'SOURCE_UNAVAILABLE'],
  [new ServiceRpcRemoteError(400, 'INVALID', 'dx-secret'), 'EXPORT_FAILED'],
  [
    Object.assign(new Error('dx-secret'), { code: 'ECONNRESET' }),
    'SOURCE_UNAVAILABLE',
  ],
  [
    Object.assign(new Error('dx-secret'), { code: 'ETIMEDOUT' }),
    'SOURCE_UNAVAILABLE',
  ],
  [new Error('dx-secret'), 'EXPORT_FAILED'],
  [new ServiceRpcRemoteError(403, 'DENIED', 'dx-secret'), 'FORBIDDEN'],
  [
    new ServiceRpcRemoteError(413, 'FILE_TOO_LARGE', 'dx-secret'),
    'EXPORT_TOO_LARGE',
  ],
  [new ServiceRpcError('RPC_TIMEOUT', 'dx-secret'), 'SOURCE_UNAVAILABLE'],
] as const)('maps %s to %s without exposing details', (error, code) =>
  expect(failureCode(error)).toBe(code),
);

describe('export.create validation', () => {
  const user = {
    sub: 'dx-user',
    iss: 'dx-issuer',
    permissions: ['users:read'],
  };
  const input = {
    user,
    requestId: 'dx-request',
    type: 'users',
    format: 'csv',
    locale: 'en',
  };
  const jobs = new Jobs(
    { db: { collection: jest.fn() } } as never,
    {} as never,
    {} as never,
    EXPORT_DEFINITIONS,
  );
  test.each([
    ['unknown type', { type: 'dx-unknown' }, 400, 'EXPORT_TYPE_UNKNOWN'],
    [
      'missing required param',
      { type: 'project-tasks', params: {} },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'unsupported filter',
      { filters: { secret: 'dx' } },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'missing permission',
      { user: { ...user, permissions: ['dx-other'] } },
      403,
      'FORBIDDEN',
    ],
  ] as const)('rejects %s', async (_, patch, statusCode, code) => {
    await expect(jobs.create({ ...input, ...patch })).rejects.toMatchObject({
      statusCode,
      code,
    });
  });
});
