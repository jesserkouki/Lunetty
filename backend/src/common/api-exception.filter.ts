import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import type { Request, Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (
      status < HttpStatus.INTERNAL_SERVER_ERROR &&
      exception instanceof HttpException
    ) {
      response.status(status).json(exception.getResponse());
      return;
    }

    const correlationId = randomUUID();
    this.logger.error(
      `Unhandled HTTP ${status} (${correlationId}) ${request.method} ${request.path}: ${inspect(exception, { depth: null, colors: false })}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    response.setHeader('X-Correlation-Id', correlationId);
    response.status(status).json({
      statusCode: status,
      message: `Une erreur interne est survenue. Réessayez plus tard. Référence : ${correlationId}`,
      correlationId,
    });
  }
}
