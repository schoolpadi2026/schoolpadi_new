import type { RequestHandler } from 'express';
import { readHealth } from '../services/health.service.js';
export const getHealth: RequestHandler = (_request,response) => { response.status(200).json(readHealth()); };
