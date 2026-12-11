import Fastify from 'fastify';
import cors from '@fastify/cors';
import { ZodError } from 'zod';
import { DomainError } from '../../../domain/errors/DomainError.js';
import { registerRoutes, type RouteDependencies } from './routes/registerRoutes.js';

export async function createHttpServer(deps: RouteDependencies) {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
    },
  });

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,https://helen-box.vercel.app')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      const isLocalDevOrigin =
        process.env.NODE_ENV !== 'production' &&
        Boolean(origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin));
      if (!origin || isLocalDevOrigin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // Global error handler translating DomainError & ZodError into clean JSON responses
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof DomainError) {
      return reply.code(err.statusCode).send({
        error: err.code,
        message: err.message,
      });
    }
    if (err instanceof ZodError) {
      return reply.code(422).send({
        error: 'VALIDATION_ERROR',
        message: 'Dados inválidos na requisição.',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    app.log.error(err);
    return reply.code(500).send({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Erro interno no servidor HelenBox.',
    });
  });

  registerRoutes(app, deps);
  return app;
}
