import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { errorHandler } from '../middleware/error-handler.js';

test('development error logs retain server diagnostics without exposing them in the response', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousConsoleError = console.error;
  const logged: unknown[][] = [];
  const responseBody: { error?: { code: string; message: string } } = {};
  let responseStatus = 0;
  process.env.NODE_ENV = 'development';
  console.error = (...args: unknown[]) => { logged.push(args); };
  try {
    errorHandler(
      Object.assign(new Error('column email_type does not exist'), { code: '42703' }),
      { method: 'GET', path: '/api/v1/portal/admin/students' } as Request,
      { status(status: number) { responseStatus = status; return this; }, json(body: typeof responseBody) { Object.assign(responseBody, body); return this; } } as unknown as Response,
      (() => undefined) as never,
    );
  } finally {
    console.error = previousConsoleError;
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }

  assert.equal(responseStatus, 500);
  assert.deepEqual(responseBody, { error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' } });
  assert.equal(logged.length, 1);
  assert.match(JSON.stringify(logged[0]), /email_type/);
  assert.match(JSON.stringify(logged[0]), /42703/);
  assert.doesNotMatch(JSON.stringify(responseBody), /email_type|42703/);
});

test('production error responses remain generic and do not log exception details', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousConsoleError = console.error;
  let logCount = 0;
  let responseStatus = 0;
  const responseBody: { error?: { code: string; message: string } } = {};
  process.env.NODE_ENV = 'production';
  console.error = () => { logCount++; };
  try {
    errorHandler(
      new Error('private database detail'),
      { method: 'GET', path: '/api/v1/portal/admin/students' } as Request,
      { status(status: number) { responseStatus = status; return this; }, json(body: typeof responseBody) { Object.assign(responseBody, body); return this; } } as unknown as Response,
      (() => undefined) as never,
    );
  } finally {
    console.error = previousConsoleError;
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }

  assert.equal(responseStatus, 500);
  assert.deepEqual(responseBody, { error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' } });
  assert.equal(logCount, 0);
});
