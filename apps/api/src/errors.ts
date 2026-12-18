import type { ErrorRequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  _next,
) => {
  let status = 500,
    code = 'INTERNAL_ERROR',
    message = 'An unexpected error occurred',
    details: unknown;
  if (error instanceof AppError) {
    ({ status, code, message } = error);
  } else if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid request';
    details = error.issues.map((i) => ({ path: i.path, message: i.message }));
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      status = 409;
      code = 'CONFLICT';
      message = 'Record already exists';
    } else if (error.code === 'P2025' || error.code === 'P2003') {
      status = 404;
      code = 'NOT_FOUND';
      message = 'Record not found';
    }
  } else if (error instanceof SyntaxError && 'body' in error) {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON body';
  } else if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.too.large'
  ) {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  }
  if (status === 500)
    console.error(
      JSON.stringify({
        requestId: res.locals.requestId,
        event: 'request_failed',
        errorType: error instanceof Error ? error.name : 'unknown',
        // Codes only: error messages/metadata may contain connection secrets or SQL.
        ...(error instanceof Prisma.PrismaClientKnownRequestError
          ? {
              databaseCode: error.code,
              databaseCause: (
                error.meta?.driverAdapterError as
                  { cause?: { kind?: string } } | undefined
              )?.cause?.kind,
            }
          : {}),
      }),
    );
  res.status(status).json({
    error: {
      code,
      message,
      requestId: res.locals.requestId,
      ...(details ? { details } : {}),
    },
  });
};
