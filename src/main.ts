import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createServer } from 'node:net';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { validateEnv } from './config/validate-env';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

const DEFAULT_PORT = 3201;
const MAX_PORT_ATTEMPTS = 20;

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once('error', () => {
      resolve(false);
    });
    server.listen(port, () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

async function resolvePort(preferred: number): Promise<number> {
  for (let offset = 0; offset < MAX_PORT_ATTEMPTS; offset += 1) {
    const candidate = preferred + offset;
    if (await isPortFree(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `No hay puerto libre entre ${preferred} y ${preferred + MAX_PORT_ATTEMPTS - 1}`,
  );
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const env = validateEnv();
  const preferred = env.PORT || DEFAULT_PORT;
  const port = await resolvePort(preferred);

  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableCors({
    origin: env.CORS_ORIGIN,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  await app.listen(port);

  if (port !== preferred) {
    logger.warn(`Puerto ${preferred} ocupado. Usando ${port}.`);
  }

  logger.log(`API lista en http://localhost:${port}/api/v1`);
  logger.log(`Health: http://localhost:${port}/api/v1/health`);
}

void bootstrap();
