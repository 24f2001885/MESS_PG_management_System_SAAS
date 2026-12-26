import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { ApiError } from '@messmate/shared/types/health';
import type { Response } from 'express';
import type { RequestWithId } from '../middleware/request-id.middleware';

const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

const DEFAULT_MESSAGE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'The request format is invalid.',
  [HttpStatus.UNAUTHORIZED]: 'Sign in to continue.',
  [HttpStatus.FORBIDDEN]: 'You do not have permission to perform this action.',
  [HttpStatus.NOT_FOUND]: 'The requested resource was not found.',
  [HttpStatus.CONFLICT]: 'The request conflicts with the current state.',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'One or more rules were violated.',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Too many requests. Please try again shortly.',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'Service is temporarily unavailable. Please try again.',
};

interface StructuredExceptionBody {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http_ctx = host.switchToHttp();
    const res = http_ctx.getResponse<Response>();
    const req = http_ctx.getRequest<RequestWithId>();
    const request_id = req.request_id ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred. Please try again.';
    let details: unknown[] = [];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_CODE_MAP[status] ?? 'INTERNAL_ERROR';
      message = DEFAULT_MESSAGE_MAP[status] ?? message;

      const raw = exception.getResponse();
      if (typeof raw === 'object' && raw !== null) {
        const body = raw as StructuredExceptionBody;
        if (typeof body.code === 'string' && body.code.length > 0) {
          code = body.code;
        }
        if (typeof body.message === 'string' && body.message.length > 0) {
          message = body.message;
        } else if (Array.isArray(body.message) && body.message.length > 0) {
          details = body.message;
        }
        if (Array.isArray(body.details)) {
          details = body.details;
        }
      }
    }

    const payload: ApiError = {
      error: {
        code,
        message,
        details,
        request_id,
      },
    };

    res.status(status).json(payload);
  }
}
