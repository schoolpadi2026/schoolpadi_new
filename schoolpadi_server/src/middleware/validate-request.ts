import type { RequestHandler } from 'express';
import { z } from 'zod';

export function validateBody(schema: z.ZodType): RequestHandler {
  return (request, response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request body validation failed.',
          issues: result.error.issues.map((issue) => ({ path: issue.path.map(String), code: issue.code })),
        },
      });
      return;
    }
    request.body = result.data;
    next();
  };
}
