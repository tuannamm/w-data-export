import { Logger } from '@nestjs/common';
import { createReadStream, createWriteStream, openAsBlob } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { buildGatewayData } from '@lib-infrastructure/gateway-rpc';
import {
  ServiceRpcClient,
  ServiceRpcError,
} from '@org/service-discovery-client';
import {
  type Job,
  type ExportDefinition,
  type RowContext,
  authorize,
  Failure,
  owner,
  files,
} from './model';
import { cell, write } from './writer';

async function* read(path: string) {
  const input = createReadStream(path);
  try {
    for await (const line of createInterface({ input, crlfDelay: Infinity }))
      yield JSON.parse(line);
  } finally {
    input.destroy();
  }
}
const mime = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export function uploadUrlRewrite(env: NodeJS.ProcessEnv) {
  const { FILE_UPLOAD_URL_REWRITE_FROM: from, FILE_UPLOAD_URL_REWRITE_TO: to } =
    env;
  for (const value of [from, to]) {
    if (value === undefined) continue;
    if (
      !URL.canParse(value) ||
      !['http:', 'https:'].includes(new URL(value).protocol)
    )
      throw Error('Invalid upload rewrite URL');
  }
  const source = from && new URL(from).origin;
  const target = to && new URL(to).origin;
  return (url: string) => {
    if (!source && !target) return url;
    const parsed = URL.parse(url);
    if (!parsed || (parsed.origin !== source && parsed.origin !== target)) {
      Logger.warn('Rejected upload origin: ' + (parsed?.origin ?? 'invalid'));
      throw new Failure('EXPORT_FAILED');
    }
    return target && parsed.origin === source
      ? target + parsed.pathname + parsed.search + parsed.hash
      : url;
  };
}
type TaskFields = { taskId: string; customFields: Record<string, unknown> };
export function mergeCustomFields<T extends { id: string }>(
  rows: T[],
  items: TaskFields[],
) {
  const fields = new Map(items.map((item) => [item.taskId, item.customFields]));
  return rows.map((row) => ({
    ...row,
    customFields: fields.get(row.id) ?? {},
  }));
}
export async function runExport(
  j: Job,
  d: ExportDefinition,
  rpc: ServiceRpcClient,
  uploadUrl: (url: string) => string,
  confirm: (fileId: string) => Promise<void>,
) {
  const requestId = j._id;
  const auth = (await rpc.send(
    'w-authorization',
    'authorization.access.resolve',
    buildGatewayData({ params: { id: j.requestedBy.sub }, requestId }),
  )) as { permissions: string[] };
  authorize(d, auth.permissions);
  const user = { ...j.requestedBy, permissions: auth.permissions };
  const scope = owner(j);
  const dir = await mkdtemp(tmpdir() + '/dx-');
  const path = dir + '/rows',
    output = dir + '/output';
  let rowCount = 0;
  async function* pages() {
    let cursor: string | undefined,
      page = 1;
    const offset = d.pattern === 'identity.users.list';
    const numbered = [
      'identity.directory.list',
      'authorization.roles.listUsers',
    ].includes(d.pattern);
    while (true) {
      const paging = offset
        ? { offset: rowCount }
        : numbered
          ? { page }
          : cursor
            ? { cursor }
            : {};
      const result: any = await rpc.send(
        d.service,
        d.pattern,
        buildGatewayData({
          user: d.forwardPermissions ? user : j.requestedBy,
          requestId,
          params: j.params,
          query: {
            ...j.filters,
            ...(d.paginated ? { limit: 100, ...paging } : {}),
          },
        }),
      );
      const items = Array.isArray(result) ? result : result.items;
      if (!Array.isArray(items)) throw Error('Invalid page');
      if ((rowCount += items.length) > 50000)
        throw new Failure('EXPORT_TOO_LARGE');
      yield* items;
      if (!d.paginated || Array.isArray(result)) return;
      if (offset) {
        if (items.length < 100) return;
      } else if (numbered) {
        if (page++ * 100 >= result.total || !items.length) return;
      } else {
        if (!result.pageInfo.nextCursor) return;
        if (cursor === result.pageInfo.nextCursor)
          throw Error('Repeated cursor');
        cursor = result.pageInfo.nextCursor;
      }
    }
  }
  async function* records() {
    if (!d.customFields) {
      for await (const item of pages()) yield JSON.stringify(item) + '\n';
      return;
    }
    let batch: { id: string }[] = [];
    async function* enriched() {
      const taskIds = [...new Set(batch.map((row) => row.id))];
      const result = (await rpc.send(
        d.service,
        'resource.tasks.customFields.batch',
        buildGatewayData({ user, requestId, body: { taskIds } }),
      )) as { items: TaskFields[] };
      for (const row of mergeCustomFields(batch, result.items))
        yield JSON.stringify(row) + '\n';
    }
    for await (const item of pages()) {
      if (typeof item?.id !== 'string' || !item.id.trim())
        throw Error('Invalid task id');
      batch.push(item);
      if (batch.length === 100) {
        yield* enriched();
        batch = [];
      }
    }
    if (batch.length) yield* enriched();
  }
  try {
    await pipeline(records(), createWriteStream(path));
    const columns = [
      ...d.columns,
      ...((await d.dynamicColumns?.(read(path))) ?? []),
    ];
    const users = new Map<string, string>(),
      projects = new Map<string, string>();
    const ctx: RowContext = {
      locale: j.locale,
      userName: (id) => (id ? (users.get(id) ?? id) : ''),
      projectName: (id) => (id ? (projects.get(id) ?? id) : ''),
    };
    if (rowCount && d.lookups?.includes('projects')) {
      let cursor: string | undefined;
      do {
        const res: any = await rpc.send(
          'w-resource-management',
          'resource.projects.list',
          buildGatewayData({
            requestId,
            user,
            query: { limit: 100, ...(cursor ? { cursor } : {}) },
          }),
        );
        for (const p of res.items) projects.set(p.projectId ?? p.id, p.name);
        if (cursor && cursor === res.pageInfo.nextCursor)
          throw Error('Repeated cursor');
        cursor = res.pageInfo.nextCursor;
      } while (cursor);
    }
    if (d.lookups?.includes('users')) {
      const ids = new Set<string>();
      const collect = {
        ...ctx,
        userName: (id: string | null) => {
          if (id) ids.add(id);
          return id ?? '';
        },
      };
      for await (const row of read(path))
        for (const col of columns) col.value(row, collect);
      const all = [...ids];
      for (let i = 0; i < all.length; i += 100) {
        const res: any = await rpc.send(
          'w-identity',
          'identity.directory.list',
          buildGatewayData({
            user: j.requestedBy,
            requestId,
            query: { ids: all.slice(i, i + 100), limit: 100 },
          }),
        );
        for (const u of res.items) users.set(u.userId, u.displayName);
      }
    }
    async function* rows() {
      yield columns.map((c) => c.header[j.locale]);
      for await (const row of read(path))
        yield columns.map((c) => c.value(row, ctx));
    }
    await write(output, j.format, j.type, rows(), j.locale);
    const fileName =
      j.type +
      '-' +
      String(cell(j.createdAt, j.locale))
        .replaceAll('-', '')
        .replace(' ', '-')
        .replace(':', '') +
      '.' +
      j.format;
    const sizeBytes = (await stat(output)).size,
      mimeType = mime[j.format];
    const { fileId, upload } = (await rpc.send(files, 'file.prepare_upload', {
      ...scope,
      fileName,
      sizeBytes,
      mimeType,
      actorId: j.requestedBy.sub,
    })) as {
      fileId: string;
      upload: { url: string; fields: Record<string, string> };
    };

    const destination = uploadUrl(upload.url);
    const body = new FormData();
    for (const [k, v] of Object.entries({
      ...upload.fields,
      'Content-Type': mimeType,
    }))
      body.append(k, v);
    body.append('file', await openAsBlob(output, { type: mimeType }), fileName);
    const response = await fetch(destination, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(120000),
      redirect: 'error',
    }).catch(() => {
      throw new ServiceRpcError('RPC_UNAVAILABLE', 'Upload failed');
    });
    await response.text();
    if (response.status >= 400 && response.status < 500)
      throw new Failure('EXPORT_FAILED');
    if (!response.ok)
      throw new ServiceRpcError('RPC_UNAVAILABLE', 'Upload failed');
    await confirm(fileId);
    return { fileId, fileName, rowCount, sizeBytes };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
