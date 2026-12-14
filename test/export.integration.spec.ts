import * as amqp from 'amqplib';
import {
  OUTBOX_COLLECTION,
  type OutboxRecord,
} from '@lib-infrastructure/events';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:net';
import { Workbook } from 'exceljs';
import { NestFactory } from '@nestjs/core';
import { Controller, Logger, Module } from '@nestjs/common';
import {
  ClientProxyFactory,
  MessagePattern,
  Transport,
  type MicroserviceOptions,
  type ClientProxy,
} from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import type { INestApplication } from '@nestjs/common';
import {
  getDatabaseConnectionToken,
  UnitOfWork,
  type DatabaseConnection,
} from '@lib-infrastructure/database';
import {
  acquireTestInfra,
  type TestInfraScope,
} from '@lib-infrastructure/jest-preset/test-infra';
import { startRabbitMQ } from '@lib-infrastructure/rabbitmq';
import {
  ServiceRpcClient,
  ServiceRpcError,
  ServiceRpcRemoteError,
} from '@org/service-discovery-client';
import { Files } from '../../w-file-management/src/application/files';
import { FileRepository } from '../../w-file-management/src/infrastructure/file.repository';
import { MinioObjects } from '../../w-file-management/src/infrastructure/minio';
import { limits } from '../../w-file-management/src/domain/file';
import { AppModule } from '../src/app.module';
import { Jobs } from '../src/jobs';
import type { Job } from '../src/model';
jest.setTimeout(150000);
const tag = 'dx-' + randomUUID();
let taskClient: ClientProxy;
@Controller()
class TaskOwner {
  readonly batches: { taskIds: string[]; user: unknown; requestId: string }[] =
    [];
  @MessagePattern('resource.projects.list')
  projects({ cursor }: { cursor?: string }) {
    const items = cursor
      ? [{ id: 'dx-project', name: 'dx-second-page' }]
      : Array.from({ length: 100 }, (_, i) => ({
          id: 'dx-project-' + i,
          name: 'dx-other',
        }));
    return {
      items,
      pageInfo: {
        limit: 100,
        hasPrev: !!cursor,
        hasNext: !cursor,
        prevCursor: cursor ? 'prev' : null,
        nextCursor: cursor ? null : 'next',
      },
    };
  }
  @MessagePattern('resource.tasks.listMine')
  list({ cursor }: { cursor?: string }) {
    const start = Number(cursor ?? 0);
    const items = Array.from(
      { length: Math.min(100, 250 - start) },
      (_, i) => ({
        id: 'dx-' + (start + i),
        key: 'dx-' + (start + i),
        projectId: 'dx-project',
      }),
    );
    return {
      items,
      pageInfo: {
        limit: 100,
        hasPrev: !!cursor,
        hasNext: start + 100 < 250,
        prevCursor: cursor ? 'prev' : null,
        nextCursor: start + 100 < 250 ? String(start + 100) : null,
      },
    };
  }
  @MessagePattern('resource.tasks.customFields.batch')
  fields(data: { taskIds: string[]; user: unknown; requestId: string }) {
    this.batches.push(data);
    return {
      items: data.taskIds
        .filter((id) => id !== 'dx-1')
        .reverse()
        .map((taskId) => ({
          taskId,
          typeId: 'dx-type',
          schemaVersion: 1,
          customFields:
            taskId === 'dx-202' ? { late: 'dx-last' } : { severity: taskId },
        })),
    };
  }
}
@Module({ controllers: [TaskOwner] })
class TaskModule {}
const input = {
  user: { sub: tag, iss: 'dx-issuer', permissions: ['users:read'] },
  requestId: tag,
  locale: 'en',
  type: 'users',
  format: 'csv',
};
let connection: amqp.ChannelModel, events: amqp.Channel;
let alias: string;
let app: INestApplication,
  infra: TestInfraScope,
  jobs: Jobs,
  db: DatabaseConnection,
  files: Files;
let unavailable = false,
  allowed = true,
  large = false;
const collection = () => db.db!.collection<Job>('exports');
const live = (ownerId: string) => files.list({ ownerType: 'export', ownerId });
beforeAll(async () => {
  infra = await acquireTestInfra({
    project: 'w-data-export',
    suite: tag,
    services: ['mongo', 'rabbitmq', 'minio'],
  });
  const { endpoint, region, bucket, accessKey, secretKey } = infra.minio!;
  const internal = new URL(endpoint);
  internal.hostname =
    internal.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  alias = internal.origin;
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((r) => server.close(() => r()));
  delete process.env.REGISTRY_URL;
  Object.assign(process.env, {
    SERVICE_NAME: 'w-data-export',
    SERVICE_DISCOVERY_DISABLED: 'true',
    HEALTH_PORT: String(port),
    RABBITMQ_RETRY_DELAYS_MS: '100,200,300',
    RABBITMQ_QUEUE: 'w-data-export',
    RABBITMQ_EXCHANGE: 'pm.events',
    RABBITMQ_URI: infra.rabbitmq!.uri,
    MONGODB_URI: infra.mongo!.uri,
    FILE_UPLOAD_URL_REWRITE_FROM: new URL(endpoint).origin,
    FILE_UPLOAD_URL_REWRITE_TO: alias,
    MINIO_ENDPOINT: endpoint,
    MINIO_PUBLIC_URL: endpoint,
    MINIO_REGION: region,
    MINIO_ACCESS_KEY: accessKey,
    MINIO_SECRET_KEY: secretKey,
    FILE_BUCKET: bucket,
    FILE_MAX_SIZE_BYTES: '26214400',
    FILE_MAX_FILES_PER_OWNER: '3',
    FILE_ALLOWED_MIME_TYPES:
      'image/png,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    FILE_INLINE_MIME_TYPES: 'image/png',
    FILE_OWNER_DELETED_EVENTS: 'task.deleted=task:taskId',
  });
  app = await NestFactory.create(await AppModule.forRoot(), {
    logger: false,
    abortOnError: false,
  });
  db = app.get(getDatabaseConnectionToken());
  files = new Files(
    limits(process.env),
    new FileRepository(db, app.get(UnitOfWork)),
    new MinioObjects(),
  );
  jobs = app.get(Jobs);
  await app.init();
  await startRabbitMQ(app);
  await app.startAllMicroservices();
  connection = await amqp.connect(infra.rabbitmq!.uri);
  events = await connection.createChannel();
  await events.assertQueue(tag, { exclusive: true });
  await events.bindQueue(tag, 'pm.events', 'export.*');
});
beforeEach(() => {
  allowed = true;
  large = false;
  unavailable = false;
  jest
    .spyOn(app.get(ServiceRpcClient), 'send')
    .mockImplementation(async (_, pattern, data: any) => {
      expect(app.get(UnitOfWork).currentSession()).toBeUndefined();
      switch (pattern) {
        case 'resource.tasks.listMine':
        case 'resource.projects.list':
        case 'resource.tasks.customFields.batch':
          return firstValueFrom(taskClient.send(pattern, data));
        case 'authorization.access.resolve':
          return { permissions: allowed ? ['users:read'] : [] };
        case 'identity.users.list':
          if (unavailable)
            throw new ServiceRpcError('RPC_TIMEOUT', 'dx-source');
          return {
            items: large
              ? Array(50001).fill({ username: 'dx-row' })
              : [{ username: 'dx-row' }],
            offset: 0,
            limit: 100,
          };
        case 'file.prepare_upload':
          return files.prepare(data);
        case 'file.confirm_upload':
          return files.confirm(data);
        case 'file.download_url':
          return files.download(data);
        case 'file.list':
          return files.list(data);
        case 'file.delete':
          return files.delete(data);
        default:
          throw Error(pattern);
      }
    });
});
afterAll(async () => {
  try {
    await connection?.close();
    await app?.close();
  } finally {
    await infra?.cleanup();
  }
});
async function done(exportId: string) {
  for (let i = 0; i < 200; i++) {
    const j = await jobs.get({ ...input, exportId });
    if (['failed', 'ready'].includes(j.status)) return j;
    await delay(75);
  }
  throw Error('Timed out ' + exportId);
}
test('exports 250 tasks over three pages, resolves a second-page project and leaves omitted fields blank', async () => {
  const server = await NestFactory.createMicroservice<MicroserviceOptions>(
    TaskModule,
    {
      logger: false,
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
    },
  );
  await server.listen();
  try {
    taskClient = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: {
        host: '127.0.0.1',
        port: (server.unwrap() as any).address().port,
      },
    });
    const { exportId } = await jobs.create({
      ...input,
      user: { ...input.user, permissions: ['dx-stale'] },
      type: 'my-tasks',
      format: 'xlsx',
    });
    expect(await done(exportId)).toMatchObject({
      status: 'ready',
      rowCount: 250,
    });
    const { batches } = server.get(TaskOwner);
    expect(batches.map((b) => b.taskIds.length)).toEqual([100, 100, 50]);
    expect(batches.flatMap((b) => b.taskIds)).toEqual(
      Array.from({ length: 250 }, (_, i) => 'dx-' + i),
    );
    for (const batch of batches)
      expect(batch).toMatchObject({ user: input.user, requestId: exportId });
    const { url } = (await jobs.download({ ...input, exportId })) as {
      url: string;
    };
    const book = new Workbook();
    await book.xlsx.load(await (await fetch(url)).arrayBuffer());
    const sheet = book.worksheets[0];
    expect(sheet.rowCount).toBe(251);
    expect(sheet.getCell(251, 1).value).toBe('dx-249');
    expect(sheet.getCell(251, 2).value).toBe('dx-second-page');
    const last = sheet.columnCount;
    expect(sheet.getCell(1, last - 1).value).toBe('late');
    expect(sheet.getCell(1, last).value).toBe('severity');
    expect(sheet.getCell(2, last).value).toBe('dx-0');
    expect(sheet.getCell(3, 1).value).toBe('dx-1');
    expect(sheet.getCell(3, last - 1).text).toBe('');
    expect(sheet.getCell(3, last).text).toBe('');
    expect(sheet.getCell(204, last - 1).value).toBe('dx-last');
  } finally {
    taskClient?.close();
    await server.close();
  }
});
test.each(['csv', 'xlsx'])('download and parse %s', async (format) => {
  const { exportId } = await jobs.create({ ...input, format });
  expect(await done(exportId)).toMatchObject({
    status: 'ready',
    rowCount: 1,
  });
  const { url } = (await jobs.download({ ...input, exportId })) as {
    url: string;
  };
  const res = await fetch(url);
  expect(res.ok).toBe(true);
  const book = new Workbook();
  if (format === 'xlsx') await book.xlsx.load(await res.arrayBuffer());
  else {
    const { Readable } = await import('node:stream');
    await book.csv.read(Readable.from([await res.text()]));
  }
  expect(book.worksheets[0].getCell('A2').value).toBe('dx-row');
});
async function ready() {
  const { exportId } = await jobs.create(input);
  const job = await done(exportId);
  expect(job.status).toBe('ready');
  return job;
}
test('server posts the signed policy to a different MinIO hostname', async () => {
  const post = jest.spyOn(global, 'fetch');
  await ready();
  expect(post).toHaveBeenCalledWith(
    expect.stringMatching('^' + alias + '/'),
    expect.objectContaining({ method: 'POST' }),
  );
});
test('an unexpected upload origin fails without posting or logging signed data', async () => {
  const post = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(Error('Unexpected network request'));
  const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => {});
  jest.spyOn(files, 'prepare').mockResolvedValueOnce({
    fileId: 'dx-file',
    expiresAt: new Date(),
    upload: {
      url: 'https://dx-other.invalid/private?signature=dx-secret',
      fields: { policy: 'dx-secret' },
    },
  });
  const { exportId } = await jobs.create(input);
  expect(await done(exportId)).toMatchObject({
    status: 'failed',
    errorCode: 'EXPORT_FAILED',
  });
  expect(post).not.toHaveBeenCalled();
  expect(warn.mock.calls).toEqual([
    ['Rejected upload origin: https://dx-other.invalid'],
  ]);
  expect((await collection().findOne({ _id: exportId }))?.attempts).toBe(1);
});
test('redelivery preserves the original file', async () => {
  const { exportId } = await ready();
  const original = await live(exportId);
  expect(original).toHaveLength(1);
  await jobs.run(exportId);
  expect(await live(exportId)).toEqual(original);
});
const other = { ...input, user: { ...input.user, sub: 'dx-other' } };
test.each(['get', 'download'] as const)(
  '%s hides another user’s ready export',
  async (method) => {
    const { exportId } = await ready();
    await expect(jobs[method]({ ...other, exportId })).rejects.toMatchObject({
      code: 'EXPORT_NOT_FOUND',
      statusCode: 404,
    });
  },
);
test('list excludes other users’ exports', async () => {
  await ready();
  expect(await jobs.list(other)).toEqual({
    items: [],
    pageInfo: {
      limit: 20,
      hasNext: false,
      hasPrev: false,
      nextCursor: null,
      prevCursor: null,
    },
  });
});
test('export.list supports forward and backward library cursors', async () => {
  await ready();
  await ready();
  const first = await jobs.list({ ...input, limit: 1 });
  expect(first.pageInfo.hasNext).toBe(true);
  const second = await jobs.list({
    ...input,
    limit: 1,
    cursor: first.pageInfo.nextCursor,
  });
  expect(second.items[0].exportId).not.toBe(first.items[0].exportId);
  expect(second.pageInfo.hasPrev).toBe(true);
  expect(
    await jobs.list({ ...input, limit: 1, cursor: second.pageInfo.prevCursor }),
  ).toEqual(first);
  await expect(jobs.list({ ...input, cursor: 'invalid' })).rejects.toThrow(
    'VALIDATION_ERROR',
  );
});
test('download rejects a failed export', async () => {
  allowed = false;
  const { exportId } = await jobs.create(input);
  expect((await done(exportId)).status).toBe('failed');
  await expect(jobs.download({ ...input, exportId })).rejects.toMatchObject({
    code: 'EXPORT_NOT_READY',
    statusCode: 409,
  });
});
async function age() {
  const { exportId, createdAt, expiresAt } = await ready();
  const day = 86400000;
  expect(expiresAt.getTime() - createdAt.getTime()).toBeCloseTo(7 * day, -2);
  await collection().updateOne(
    { _id: exportId },
    {
      $set: {
        createdAt: new Date(Date.now() - 8 * day),
        expiresAt: new Date(Date.now() - day),
      },
    },
  );
  return exportId;
}
test('cleanup expires an eight-day-old export and deletes its file', async () => {
  const exportId = await age();
  expect(await live(exportId)).toHaveLength(1);
  await jobs.cleanup();
  expect((await jobs.get({ ...input, exportId })).status).toBe('expired');
  expect(await live(exportId)).toHaveLength(0);
});
test.each(['ready', 'failed'] as const)(
  'cleanup deletes both confirmed files for an expired %s export',
  async (status) => {
    const exportId = await age();
    const scope = { ownerType: 'export', ownerId: exportId };
    const mimeType = 'text/csv';
    const extra = new Blob(['dx-extra'], { type: mimeType });
    const { fileId, upload } = await files.prepare({
      ...scope,
      actorId: tag,
      fileName: 'dx-extra.csv',
      mimeType,
      sizeBytes: extra.size,
    });
    const body = new FormData();
    for (const [key, value] of Object.entries({
      ...upload.fields,
      'Content-Type': mimeType,
    }))
      body.append(key, value);
    body.append('file', extra, 'dx-extra.csv');
    const response = await fetch(upload.url, { method: 'POST', body });
    await response.text();
    expect(response.ok).toBe(true);
    await files.confirm({ ...scope, fileId });
    if (status === 'failed')
      await collection().updateOne(
        { _id: exportId },
        { $set: { status, fileId: null, errorCode: 'EXPORT_FAILED' } },
      );
    expect(await live(exportId)).toHaveLength(2);
    await jobs.cleanup();
    expect(await live(exportId)).toHaveLength(0);
    expect((await jobs.get({ ...input, exportId })).status).toBe('expired');
  },
);
test('repeated cleanup does no more file work', async () => {
  await age();
  await jobs.cleanup();
  const remove = jest.spyOn(files, 'delete');
  await jobs.cleanup();
  expect(remove).not.toHaveBeenCalled();
});
test('rejects more than 50000 rows', async () => {
  large = true;
  expect((await done((await jobs.create(input)).exportId)).errorCode).toBe(
    'EXPORT_TOO_LARGE',
  );
});
test.each(['completed', 'failed'])(
  'publishes export.%s from the transactional outbox',
  async (action) => {
    allowed = action === 'completed';
    const { exportId } = await jobs.create(input);
    const job = await done(exportId);
    const data = {
      exportId,
      type: 'users',
      format: 'csv',
      requestedBy: tag,
      ...(allowed
        ? { rowCount: 1, fileName: job.fileName }
        : { errorCode: 'FORBIDDEN' }),
    };
    for (let i = 0; i < 150; i++) {
      const message = await events.get(tag, { noAck: true });
      if (!message) {
        await delay(50);
        continue;
      }
      const event = JSON.parse(message.content.toString()).data;
      if (event.data.exportId !== exportId) continue;
      expect(message.fields.routingKey).toBe('export.' + action);
      expect(event).toMatchObject({
        type: 'export',
        action,
        version: 1,
        source: 'w-data-export',
      });
      expect(event.data).toEqual(data);
      expect(
        await db
          .db!.collection<OutboxRecord>(OUTBOX_COLLECTION)
          .findOne({ _id: event.id }),
      ).toMatchObject({ kind: 'event', envelope: event });
      return;
    }
    throw Error('Missing export.' + action);
  },
);
test('RabbitMQ redelivers infrastructure failures up to three attempts', async () => {
  unavailable = true;
  try {
    const { exportId } = await jobs.create(input);
    expect((await done(exportId)).errorCode).toBe('SOURCE_UNAVAILABLE');
    expect((await collection().findOne({ _id: exportId }))?.attempts).toBe(3);
  } finally {
    unavailable = false;
  }
});
test('only three concurrent creates are accepted', async () => {
  const spy = jest.spyOn(jobs, 'consume').mockResolvedValue(undefined);
  const results = await Promise.allSettled(
    Array.from({ length: 6 }, () => jobs.create(input)),
  );
  const accepted = results.filter((r) => r.status === 'fulfilled');
  expect(accepted).toHaveLength(3);
  for (const r of results)
    if (r.status === 'rejected')
      expect(r.reason.code).toBe('EXPORT_LIMIT_REACHED');
  for (const { value } of accepted) await jobs.run(value.exportId);
  spy.mockRestore();
});
test('concurrent claims produce one file', async () => {
  const { exportId: id } = await jobs.create(input);
  await Promise.all([jobs.run(id), jobs.run(id)]);
  expect(await live(id)).toHaveLength(1);
});
test('a crash before commit leaves one live file after retry', async () => {
  const spy = jest.spyOn(jobs, 'consume').mockResolvedValue(undefined);
  const { exportId: crashed } = await jobs.create(input);
  const confirm = files.confirm.bind(files);
  jest.spyOn(files, 'confirm').mockImplementationOnce(async (data) => {
    const file = await confirm(data);
    jest
      .spyOn(app.get(UnitOfWork), 'run')
      .mockRejectedValueOnce(Error('dx-crash'));
    return file;
  });
  await expect(jobs.run(crashed)).rejects.toThrow('dx-crash');
  expect(await collection().findOne({ _id: crashed })).toMatchObject({
    status: 'running',
    fileId: null,
  });
  const [first] = await live(crashed);
  await collection().updateOne(
    { _id: crashed },
    { $set: { startedAt: new Date(0) } },
  );
  await jobs.run(crashed);
  expect(await live(crashed)).toHaveLength(1);
  expect((await live(crashed))[0].fileId).not.toBe(first.fileId);
  spy.mockRestore();
});
test.each([
  [503, 3, 'SOURCE_UNAVAILABLE'],
  [400, 1, 'EXPORT_FAILED'],
] as const)(
  'file service HTTP %i uses %i attempt(s)',
  async (status, attempts, code) => {
    const prepare = jest
      .spyOn(files, 'prepare')
      .mockRejectedValue(
        new ServiceRpcRemoteError(status, 'dx-error', 'dx-test'),
      );
    const { exportId } = await jobs.create(input);
    expect((await done(exportId)).errorCode).toBe(code);
    expect(prepare).toHaveBeenCalledTimes(attempts);
  },
);
test('a superseded attempt deletes staging before confirmation', async () => {
  jest.spyOn(jobs, 'consume').mockResolvedValue(undefined);
  const { exportId } = await jobs.create(input);
  const prepare = files.prepare.bind(files);
  jest.spyOn(files, 'prepare').mockImplementationOnce(async (data) => {
    const upload = await prepare(data);
    await collection().updateOne({ _id: exportId }, { $inc: { attempts: 1 } });
    return upload;
  });
  const remove = jest.spyOn(files, 'delete');
  const confirm = jest.spyOn(files, 'confirm');
  await jobs.run(exportId);
  expect(confirm).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledWith(
    expect.objectContaining({ ownerId: exportId }),
  );
});
test('a late confirmation after the retry listing is removed by the winner', async () => {
  jest.spyOn(jobs, 'consume').mockResolvedValue(undefined);
  const { exportId } = await jobs.create(input);
  const confirm = files.confirm.bind(files);
  const list = files.list.bind(files);
  const release = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  jest.spyOn(files, 'confirm').mockImplementationOnce(async (data) => {
    let confirmed: Awaited<ReturnType<typeof confirm>>;
    jest.spyOn(files, 'list').mockImplementationOnce(async (owner) => {
      const before = await list(owner);
      confirmed = await confirm(data);
      return before;
    });
    started.resolve();
    await release.promise;
    return confirmed!;
  });
  const old = jobs.run(exportId);
  try {
    await Promise.race([
      started.promise,
      old.then(() => {
        throw Error('Old attempt never reached confirmation');
      }),
    ]);
    await collection().updateOne(
      { _id: exportId },
      { $set: { startedAt: new Date(0) } },
    );
    await jobs.run(exportId);
    const winner = await collection().findOne({
      _id: exportId,
      status: 'ready',
    });
    expect(await live(exportId)).toEqual([
      expect.objectContaining({ fileId: winner!.fileId }),
    ]);
  } finally {
    release.resolve();
    await old;
  }
});
