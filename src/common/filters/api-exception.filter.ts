import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

type ErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

function isMulterFileTooLarge(exception: unknown): boolean {
  return (
    typeof exception === 'object' &&
    exception !== null &&
    'code' in exception &&
    exception.code === 'LIMIT_FILE_SIZE'
  );
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (isMulterFileTooLarge(exception)) {
      response.status(HttpStatus.PAYLOAD_TOO_LARGE).json({
        error: {
          code: 'UPLOAD_TOO_LARGE',
          message: 'El archivo supera el tamaño máximo permitido (15 MB)',
        },
      } satisfies ErrorBody);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const record = exceptionResponse as Record<string, unknown>;

        if (
          typeof record.code === 'string' &&
          typeof record.message === 'string'
        ) {
          const body: ErrorBody = {
            error: {
              code: record.code,
              message: record.message,
              ...(record.details !== undefined
                ? { details: record.details }
                : {}),
            },
          };
          response.status(status).json(body);
          return;
        }

        if (Array.isArray(record.message)) {
          const body: ErrorBody = {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Datos de entrada inválidos',
              details: record.message,
            },
          };
          response.status(status).json(body);
          return;
        }
      }

      const message =
        typeof exceptionResponse === 'string'
          ? exceptionResponse
          : exception.message;

      response.status(status).json({
        error: {
          code: 'HTTP_ERROR',
          message,
        },
      } satisfies ErrorBody);
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Error interno del servidor',
      },
    } satisfies ErrorBody);
  }
}
