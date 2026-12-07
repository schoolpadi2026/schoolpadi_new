import type { ErrorRequestHandler } from 'express';
export const errorHandler: ErrorRequestHandler = (error,request,response,next) => { void error; void request; void next; response.status(500).json({error:{code:'INTERNAL_SERVER_ERROR',message:'An unexpected error occurred.'}}); };
