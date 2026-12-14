import type { ExportDefinition } from '../model';
import { PLATFORM_EXPORTS } from './platform.exports';
import { RESOURCE_EXPORTS } from './resource.exports';

const ALL_EXPORTS: readonly ExportDefinition[] = [
  ...RESOURCE_EXPORTS,
  ...PLATFORM_EXPORTS,
];

export const EXPORT_DEFINITIONS: ReadonlyMap<string, ExportDefinition> = new Map(
  ALL_EXPORTS.map((definition) => [definition.type, definition]),
);
