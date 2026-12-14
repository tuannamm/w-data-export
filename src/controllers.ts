import { Controller, UseFilters } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CommandPattern,
  NonRetryableError,
  type RmqCommand,
} from '@lib-infrastructure/rabbitmq';
import { createGatewayErrorFilter } from '@lib-infrastructure/gateway-rpc/worker';
import type { GatewayData } from '@lib-infrastructure/gateway-rpc';
import { Jobs } from './jobs';
import { Failure } from './model';
@Controller()
@UseFilters(
  createGatewayErrorFilter({
    service: 'data export',
    map: (e) =>
      e instanceof Failure
        ? { code: e.code, message: e.message, statusCode: e.statusCode }
        : undefined,
  }),
)
export class ExportRpc {
  constructor(private jobs: Jobs) {}
  @MessagePattern('export.create') create(@Payload() i: GatewayData) {
    return this.jobs.create(i);
  }
  @MessagePattern('export.list') list(@Payload() i: GatewayData): ReturnType<Jobs['list']> {
    return this.jobs.list(i);
  }
  @MessagePattern('export.get') get(@Payload() i: GatewayData) {
    return this.jobs.get(i);
  }
  @MessagePattern('export.download') download(@Payload() i: GatewayData) {
    return this.jobs.download(i);
  }
}
@Controller()
export class Messages {
  constructor(private jobs: Jobs) {}
  @CommandPattern('export.run') run(
    @Payload() c: RmqCommand<{ exportId: string }>,
  ) {
    if (
      c.pattern !== 'export.run' ||
      c.version !== 1 ||
      c.target !== 'w-data-export' ||
      typeof c.data?.exportId !== 'string'
    )
      throw new NonRetryableError('Invalid export command');
    return this.jobs.consume(c);
  }
  @CommandPattern('export.cleanup') cleanup(
    @Payload() c: RmqCommand<{ exportId: string }>,
  ) {
    if (
      c.pattern !== 'export.cleanup' ||
      c.version !== 1 ||
      c.target !== 'w-data-export'
    )
      throw new NonRetryableError('Invalid cleanup command');
    return this.jobs.consume(c);
  }
}
