export interface ExportColumn {
  key: string;
  header: { vi: string; en: string };
  value: (row: any, ctx: RowContext) => CellValue;
}
export type CellValue = string | number | boolean | Date | null;
export interface ExportDefinition {
  type: string; // e.g. 'project-tasks'
  service: string;
  pattern: string; // owner RPC
  requiredPermissions: string[];
  forwardPermissions: boolean;
  params: string[]; // required path params, e.g. ['projectId']
  filters: string[]; // allowed query filters (same names as the list API)
  paginated: boolean;
  columns: ExportColumn[];
  customFields?: boolean;
  dynamicColumns?: (rows: AsyncIterable<any>) => Promise<ExportColumn[]>; // e.g. task custom fields
  lookups?: Array<'users' | 'projects'>; // ids → names resolved via RowContext
}
export interface RowContext {
  locale: 'vi' | 'en';
  userName(id: string | null): string;
  projectName(id: string | null): string;
}

import type { GatewayUser } from '@lib-infrastructure/gateway-rpc';
import {
  ServiceRpcError,
  ServiceRpcRemoteError,
} from '@org/service-discovery-client';
export interface Job {
  _id: string;
  type: string;
  params: Record<string, string>;
  filters: Record<string, unknown>;
  format: 'csv' | 'xlsx';
  locale: 'vi' | 'en';
  requestedBy: GatewayUser;
  status: 'queued' | 'running' | 'failed' | 'ready' | 'expired';
  errorCode: string | null;
  rowCount: number | null;
  sizeBytes: number | null;
  fileId: string | null;
  fileName: string | null;
  attempts: number;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  expiresAt: Date;
}
export class Failure extends Error {
  constructor(
    readonly code: string,
    readonly statusCode = 400,
  ) {
    super(code);
  }
}
export function authorize(def: ExportDefinition, permissions: unknown) {
  if (
    !Array.isArray(permissions) ||
    !permissions.every((p) => typeof p === 'string') ||
    !def.requiredPermissions.every((p) => permissions.includes(p))
  )
    throw new Failure('FORBIDDEN', 403);
}
export function failureCode(e: unknown) {
  if (
    e instanceof Failure &&
    ['FORBIDDEN', 'EXPORT_TOO_LARGE'].includes(e.code)
  )
    return e.code;
  if (e instanceof ServiceRpcRemoteError) {
    if (e.statusCode >= 500) return 'SOURCE_UNAVAILABLE';
    if (e.statusCode === 403 || e.statusCode === 401) return 'FORBIDDEN';
    if (e.remoteCode === 'FILE_TOO_LARGE') return 'EXPORT_TOO_LARGE';
  } else if (e instanceof ServiceRpcError) return 'SOURCE_UNAVAILABLE';
  if (
    e instanceof Error &&
    (e.name === 'TimeoutError' ||
      [
        'ECONNREFUSED',
        'ECONNRESET',
        'ETIMEDOUT',
        'EPIPE',
        'ENOTFOUND',
        'EAI_AGAIN',
        'EHOSTUNREACH',
        'ENETUNREACH',
      ].includes((e as NodeJS.ErrnoException).code ?? ''))
  )
    return 'SOURCE_UNAVAILABLE';
  return 'EXPORT_FAILED';
}
export const owner = (j: Job) => ({ ownerType: 'export', ownerId: j._id });
export const files = 'w-file-management';
