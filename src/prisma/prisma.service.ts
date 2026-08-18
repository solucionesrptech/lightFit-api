import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  connectPrismaWithRetry,
  PRISMA_CONNECT_ATTEMPTS,
} from './prisma-connect.retry';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    await connectPrismaWithRetry(() => this.$connect(), {
      onRetry: (attempt) => {
        this.logger.warn(
          `Base de datos no disponible. Reintento ${attempt}/${PRISMA_CONNECT_ATTEMPTS}...`,
        );
      },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
