import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EventPublishModule } from '@lib-infrastructure/events';
import { HealthModule, ServiceDiscoveryModule } from '@lib-infrastructure/core';
import {
  DatabaseModule,
  getUnitOfWorkToken,
  type UnitOfWork,
  createDatabaseIndicator,
  getDatabaseConnectionToken,
  type DatabaseConnection,
} from '@lib-infrastructure/database';
import { RabbitMQModule, RabbitMQService } from '@lib-infrastructure/rabbitmq';
import { Jobs } from './jobs';
import { ExportRpc, Messages } from './controllers';
import { ServiceRpcClient } from '@org/service-discovery-client';
import { CqrsModule } from '@nestjs/cqrs';
import { EXPORT_DEFINITIONS } from './exports';
const rabbitMQ = RabbitMQModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: () => ({
    prefetch: 1,
    queue: process.env.RABBITMQ_QUEUE ?? 'w-data-export',
    exchange: process.env.RABBITMQ_EXCHANGE ?? 'pm.events',
  }),
});
@Module({})
export class AppModule {
  static async forRoot(): Promise<DynamicModule> {
    const config = await ConfigModule.forRoot({ isGlobal: true, cache: true });
    process.env.PORT ??= '4015';
    process.env.HEALTH_PORT ??= '9015';
    process.env.SERVICE_NAME ??= 'w-data-export';
    return {
      module: AppModule,
      imports: [
        config,
        DatabaseModule,
        rabbitMQ,
        CqrsModule.forRoot(),
        EventPublishModule.forRoot(),
        ServiceDiscoveryModule.forRoot(),
        HealthModule.forRootAsync({
          imports: [DatabaseModule, rabbitMQ],
          inject: [getDatabaseConnectionToken(), RabbitMQService],
          useFactory: (
            connection: DatabaseConnection,
            rabbit: RabbitMQService,
          ) => ({
            indicators: [
              createDatabaseIndicator(connection),
              {
                name: 'rabbitmq',
                probes: ['ready'],
                check: async () => ({ status: rabbit.isReady ? 'up' : 'down' }),
              },
            ],
          }),
        }),
      ],
      controllers: [ExportRpc, Messages],
      providers: [
        {
          provide: ServiceRpcClient,
          useFactory: () =>
            new ServiceRpcClient({
              registryUrl: process.env.REGISTRY_URL ?? 'http://localhost:8500',
              rpcTimeoutMs: 15000,
            }),
        },
        {
          provide: Jobs,
          inject: [
            getDatabaseConnectionToken(),
            getUnitOfWorkToken(),
            ServiceRpcClient,
          ],
          useFactory: (
            db: DatabaseConnection,
            uow: UnitOfWork,
            rpc: ServiceRpcClient,
          ) => new Jobs(db, uow, rpc, EXPORT_DEFINITIONS),
        },
      ],
    };
  }
}
