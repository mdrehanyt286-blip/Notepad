import type { NextFunction, Request, Response } from 'express';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class ConfigurationRequired extends ApiError {
  constructor(provider: string) {
    super(503, `${provider} is not configured. Add its credentials in Settings or set the environment variable on the server.`, 'configuration_required');
  }
}

export class UpstreamError extends ApiError {
  constructor(provider: string, detail: string, status = 502) {
    super(status, `${provider} request failed: ${detail}`.slice(0, 800), 'upstream_error');
  }
}

export function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => any) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;
  const status = err instanceof ApiError ? err.status : err?.status || 500;
  const code = err instanceof ApiError ? err.code : 'internal_error';
  const message = err instanceof ApiError ? err.message : (process.env.NODE_ENV === 'production' ? 'Internal server error' : String(err?.message || err));
  if (status >= 500) console.error('[rehanvip:error]', err);
  res.status(status).json({ error: message, code });
}
