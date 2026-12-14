import { randomUUID } from 'node:crypto';
import { paginate } from '@lib-infrastructure/database';
import {
  defineListSpec,
  PaginationError,
} from '@lib-infrastructure/pagination';
import { Schema, Types } from 'mongoose';
import type {
  DatabaseConnection,
  UnitOfWork,
} from '@lib-infrastructure/database';
import {
  INBOX_COLLECTION,
  OUTBOX_COLLECTION,
  type InboxRecord,
  type OutboxRecord,
} from '@lib-infrastructure/events';
import type { GatewayData } from '@lib-infrastructure/gateway-rpc';
import { meter } from '@lib-infrastructure/observability';
import type { RmqCommand } from '@lib-infrastructure/rabbitmq';
import {
  ServiceRpcClient,
  ServiceRpcRemoteError,
} from '@org/service-discovery-client';
import {
  type Job,
  type ExportDefinition,
  Failure,
  authorize,
  failureCode,
  files,
  owner,
} from './model';
import { runExport, uploadUrlRewrite } from './runner';
const listSpec = defineListSpec({
  name: 'exports',
  sortable: { createdAt: { field: 'createdAt', type: 'date' } },
  defaultSort: { by: 'createdAt', order: 'desc' },
  limit: { default: 20, max: 50 },
});
const exportSchema = new Schema<Job>(
  { _id: String, createdAt: Date },
  {
    collection: 'exports',
    id: false,
    strict: false,
    autoIndex: false,
    autoCreate: false,
  },
);
const source = 'w-data-export',
  lease = 30 * 60 * 1000;
const total = meter(source).createCounter('pm_exports_total'),
  duration = meter(source).createHistogram('pm_export_duration_seconds', {
    unit: 's',
  });
function view({
  _id: exportId,
  type,
  format,
  status,
  errorCode,
  rowCount,
  sizeBytes,
  fileName,
  createdAt,
  finishedAt,
  expiresAt,
}: Job) {
  return {
    exportId,
    type,
    format,
    status,
    errorCode,
    rowCount,
    sizeBytes,
    fileName,
    createdAt,
    finishedAt,
    expiresAt,
  };
}
function invalid(): never {
  throw new Failure('VALIDATION_ERROR');
}
function identity(i: GatewayData) {
  const { sub, iss } = i.user ?? {};
  if (typeof sub !== 'string' || !sub || typeof iss !== 'string' || !iss)
    throw new Failure('FORBIDDEN', 403);
  return { sub, iss };
}
function fields(value: unknown, allowed: string[]) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.includes(k))
  )
    invalid();
  return value as Record<string, unknown>;
}
export function checkLimit(count: number) {
  if (count >= 3) throw new Failure('EXPORT_LIMIT_REACHED', 429);
}
export function claim(_id: string) {
  return {
    _id,
    $or: [
      { status: 'queued' as const },
      {
        status: 'running' as const,
        startedAt: { $lte: new Date(Date.now() - lease) },
      },
    ],
  };
}
export class Jobs {
  private readonly uploadUrl = uploadUrlRewrite(process.env);
  private jobs;
  private inbox;
  constructor(
    private db: DatabaseConnection,
    private uow: UnitOfWork,
    private rpc: ServiceRpcClient,
    private registry: ReadonlyMap<string, ExportDefinition>,
  ) {
    this.jobs = db.db!.collection<Job>('exports');
    this.inbox = db.db!.collection<InboxRecord>(INBOX_COLLECTION);
  }
  private async publish(j: Job, action: 'run' | 'completed' | 'failed') {
    const now = new Date(),
      id = randomUUID(),
      run = action === 'run';
    const { type, format, rowCount, fileName, errorCode, _id: exportId } = j;
    const base = {
      id,
      source,
      version: 1,
      occurredAt: now.toISOString(),
      correlationId: exportId,
      actor: { type: 'user' as const, id: j.requestedBy.sub },
    };
    await this.db.db!.collection<OutboxRecord>(OUTBOX_COLLECTION).insertOne(
      {
        _id: id,
        seq: new Types.ObjectId(),
        source,
        ...(run
          ? {
              kind: 'command' as const,
              destination: source,
              routingKey: source,
              envelope: {
                ...base,
                pattern: 'export.run',
                target: source,
                data: { exportId },
              },
            }
          : {
              kind: 'event' as const,
              routingKey: 'export.' + action,
              envelope: {
                ...base,
                type: 'export',
                action,
                data: {
                  exportId,
                  type,
                  format,
                  requestedBy: j.requestedBy.sub,
                  ...(errorCode ? { errorCode } : { rowCount, fileName }),
                },
              },
            }),
        status: 'pending',
        attempts: 0,
        nextAttemptAt: now,
        lastError: null,
        lockedBy: null,
        lockedUntil: null,
        createdAt: now,
        publishedAt: null,
      },
      { session: this.uow.currentSession() },
    );
  }
  async create(i: GatewayData) {
    const requestedBy = identity(i),
      { type, locale, format } = i;
    const d = typeof type === 'string' && this.registry.get(type);
    if (!d) throw new Failure('EXPORT_TYPE_UNKNOWN');
    authorize(d, i.user?.permissions ?? []);
    const params = fields(i.params === undefined ? {} : i.params, d.params);
    const filters = fields(i.filters === undefined ? {} : i.filters, d.filters);
    if (
      d.params.some(
        (k) => typeof params[k] !== 'string' || !params[k].trim(),
      ) ||
      Object.values(filters).some(
        (v) =>
          !(
            typeof v === 'string' ||
            typeof v === 'boolean' ||
            typeof v === 'number' ||
            (Array.isArray(v) && v.every((x) => typeof x === 'string'))
          ),
      )
    )
      invalid();
    if (
      (locale !== 'vi' && locale !== 'en') ||
      (format !== 'csv' && format !== 'xlsx')
    )
      invalid();
    const j: Job = {
      _id: randomUUID(),
      type: d.type,
      format,
      locale,
      params: params as Record<string, string>,
      filters,
      requestedBy,
      status: 'queued',
      attempts: 0,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 86400000),
      startedAt: null,
      finishedAt: null,
      errorCode: null,
      fileId: null,
      fileName: null,
      rowCount: null,
      sizeBytes: null,
    };
    // Serialize concurrent creates for the same requester before counting active jobs.
    const locks = this.db.db!.collection<{ _id: string; lockSeq: number }>(
      'export_users',
    );
    const _id = requestedBy.sub;
    await locks.updateOne(
      { _id },
      { $setOnInsert: { lockSeq: 0 } },
      { upsert: true },
    );
    return this.uow.run(async () => {
      const session = this.uow.currentSession();
      await locks.updateOne({ _id }, { $inc: { lockSeq: 1 } }, { session });
      checkLimit(
        await this.jobs.countDocuments(
          { 'requestedBy.sub': _id, status: { $in: ['queued', 'running'] } },
          { session, limit: 3 },
        ),
      );
      await this.jobs.insertOne(j, { session });
      await this.publish(j, 'run');
      return view(j);
    });
  }
  private own(i: GatewayData) {
    const { sub, iss } = identity(i);
    return { 'requestedBy.sub': sub, 'requestedBy.iss': iss };
  }
  async list(i: GatewayData) {
    const limit = Number(i.limit ?? 20);
    if (i.cursor !== undefined && typeof i.cursor !== 'string') invalid();
    try {
      return await paginate(this.db.model<Job>('Export', exportSchema), {
        spec: listSpec,
        request: { limit, cursor: i.cursor },
        baseScope: this.own(i),
        map: view,
      });
    } catch (e) {
      if (e instanceof PaginationError) invalid();
      throw e;
    }
  }
  private async find(i: GatewayData) {
    const j =
      typeof i.exportId === 'string' &&
      (await this.jobs.findOne({ ...this.own(i), _id: i.exportId }));
    if (!j) throw new Failure('EXPORT_NOT_FOUND', 404);
    return j;
  }
  async get(i: GatewayData) {
    return view(await this.find(i));
  }
  async download(i: GatewayData) {
    const j = await this.find(i);
    if (j.status !== 'ready' || j.expiresAt <= new Date())
      throw new Failure('EXPORT_NOT_READY', 409);
    return this.rpc.send(files, 'file.download_url', {
      ...owner(j),
      fileId: j.fileId,
      disposition: 'attachment',
    });
  }
  async consume(c: RmqCommand<{ exportId: string }>) {
    const _id = source + ':' + c.id;
    const record = {
      _id,
      consumer: source,
      eventId: c.id,
      routingKey: c.pattern,
      source: c.source,
      version: 1,
      processedAt: new Date(),
    };
    if (c.pattern === 'export.run') return this.run(c.data.exportId, record);
    if (await this.inbox.findOne({ _id })) return;
    await this.cleanup();
    await this.inbox.updateOne(
      { _id },
      { $setOnInsert: record },
      { upsert: true },
    );
  }
  private recovery?: NodeJS.Timeout;
  onModuleInit() {
    this.recovery = setInterval(() => {
      void this.recover().catch(() => console.error('Export recovery failed'));
    }, 60000);
  }
  onModuleDestroy() {
    clearInterval(this.recovery);
  }
  async recover() {
    const stale = {
      status: 'running' as const,
      startedAt: { $lte: new Date(Date.now() - lease) },
    };
    for await (const job of this.jobs.find(stale)) {
      await this.uow.run(async () => {
        const result = await this.jobs.updateOne(
          { ...stale, _id: job._id },
          { $set: { status: 'queued' } },
          { session: this.uow.currentSession() },
        );
        if (result.modifiedCount) await this.publish(job, 'run');
      });
    }
  }
  private async remove(j: Job, fileId: string) {
    try {
      await this.rpc.send(files, 'file.delete', { ...owner(j), fileId });
    } catch (e) {
      if (
        !(e instanceof ServiceRpcRemoteError) ||
        e.remoteCode !== 'FILE_NOT_FOUND'
      )
        throw e;
    }
  }
  private async removeOtherFiles(j: Job, keep?: string) {
    const prior = (await this.rpc.send(files, 'file.list', owner(j))) as {
      fileId: string;
    }[];
    for (const file of prior)
      if (file.fileId !== keep) await this.remove(j, file.fileId);
  }
  async run(_id: string, record?: InboxRecord) {
    const j = await this.uow.run(async () => {
      const session = this.uow.currentSession();
      if (
        record &&
        (await this.inbox.findOne({ _id: record._id }, { session }))
      )
        return;
      const job = await this.jobs.findOneAndUpdate(
        claim(_id),
        {
          $inc: { attempts: 1 },
          $set: { status: 'running', startedAt: new Date() },
        },
        { returnDocument: 'after', session },
      );
      if (job && record) await this.inbox.insertOne(record, { session });
      return job;
    });
    if (!j) {
      const ready = await this.jobs.findOne({ _id, status: 'ready' });
      if (ready?.fileId) await this.removeOtherFiles(ready, ready.fileId);
      return;
    }
    const guard = { _id, status: 'running' as const, attempts: j.attempts };
    let errorCode: string | null = null;
    let result: Awaited<ReturnType<typeof runExport>> | undefined;
    try {
      if (j.attempts > 1) await this.removeOtherFiles(j);
      result = await runExport(
        j,
        this.registry.get(j.type)!,
        this.rpc,
        this.uploadUrl,
        async (fileId) => {
          if (!(await this.jobs.findOne(guard, { projection: { _id: 1 } }))) {
            await this.remove(j, fileId);
            throw Error('Superseded export attempt');
          }
          await this.rpc.send(files, 'file.confirm_upload', {
            ...owner(j),
            fileId,
          });
        },
      );
    } catch (e) {
      errorCode = failureCode(e);
      if (errorCode === 'SOURCE_UNAVAILABLE' && j.attempts < 3) {
        await this.uow.run(async () => {
          const session = this.uow.currentSession();
          const changed = await this.jobs.updateOne(
            guard,
            { $set: { status: 'queued' } },
            { session },
          );
          if (changed.modifiedCount && record)
            await this.inbox.deleteOne({ _id: record._id }, { session });
        });
        throw e;
      }
    }
    const status = errorCode ? 'failed' : 'ready';
    const finished = await this.uow.run(async () => {
      const changed = await this.jobs.updateOne(
        guard,
        { $set: { ...result, status, errorCode, finishedAt: new Date() } },
        { session: this.uow.currentSession() },
      );
      if (!changed.modifiedCount) return false;
      await this.publish(
        { ...j, ...result, errorCode },
        errorCode ? 'failed' : 'completed',
      );
      return true;
    });
    if (!finished) {
      if (result) await this.remove(j, result.fileId);
      return;
    }
    if (result) await this.removeOtherFiles(j, result.fileId);
    const labels = { type: j.type, format: j.format, status };
    total.add(1, labels);
    duration.record((Date.now() - j.startedAt!.getTime()) / 1000, labels);
  }
  async cleanup() {
    const filter = {
      status: { $in: ['ready' as const, 'failed' as const] },
      expiresAt: { $lt: new Date() },
    };
    for await (const j of this.jobs.find(filter).batchSize(100)) {
      await this.removeOtherFiles(j);
      await this.jobs.updateOne(
        { _id: j._id, status: j.status },
        { $set: { status: 'expired' } },
      );
    }
  }
}
