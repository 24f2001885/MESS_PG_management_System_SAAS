import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export interface RequestWithId extends Request {
  request_id?: string;
}

export function request_id_middleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const inbound = req.headers['x-request-id'];
  const candidate = Array.isArray(inbound) ? inbound[0] : inbound;
  const request_id =
    typeof candidate === 'string' && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();

  req.request_id = request_id;
  res.setHeader('X-Request-Id', request_id);
  next();
}
