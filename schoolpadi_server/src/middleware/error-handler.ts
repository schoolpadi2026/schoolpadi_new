import type { ErrorRequestHandler } from 'express';
type DiagnosticError = { name?: unknown; message?: unknown; stack?: unknown; code?: unknown };

export const errorHandler: ErrorRequestHandler = (error,request,response,next) => {
  void next;
  if (process.env.NODE_ENV === 'development') {
    const outer = error && typeof error === 'object' ? error as DiagnosticError & { original?: unknown; parent?: unknown } : null;
    const original = outer?.original && typeof outer.original === 'object' ? outer.original as DiagnosticError : null;
    const parent = outer?.parent && typeof outer.parent === 'object' ? outer.parent as DiagnosticError : null;
    const cause = original ?? parent ?? outer;
    console.error('Unhandled API request error', {
      method: request.method,
      path: request.path,
      name: typeof cause?.name === 'string' ? cause.name : 'Error',
      message: typeof cause?.message === 'string' ? cause.message : 'Unknown server error',
      code: typeof cause?.code === 'string' ? cause.code : undefined,
      stack: typeof cause?.stack === 'string' ? cause.stack : undefined,
    });
  }
  response.status(500).json({error:{code:'INTERNAL_SERVER_ERROR',message:'An unexpected error occurred.'}});
};
