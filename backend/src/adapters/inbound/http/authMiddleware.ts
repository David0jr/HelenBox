import type { FastifyRequest } from 'fastify';
import type { AuthActor } from '../../../domain/entities/index.js';
import type { IAuthVerifier } from '../../../domain/ports/out/repositories.js';
import { UnauthorizedError } from '../../../domain/errors/DomainError.js';

declare module 'fastify' {
  interface FastifyRequest {
    actor: AuthActor;
  }
}

export function createAuthPreHandler(authVerifier: IAuthVerifier) {
  const allowDevBypass = process.env.ALLOW_DEV_BYPASS_AUTH === 'true';

  return async function authenticate(request: FastifyRequest): Promise<void> {
    const header = request.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      if (token) {
        const actor = await authVerifier.verifyBearerToken(token);
        if (actor) {
          request.actor = actor;
          return;
        }
      }
      throw new UnauthorizedError('Token de acesso inválido ou expirado.');
    }

    if (allowDevBypass) {
      request.actor = {
        id: '00000000-0000-0000-0000-000000000001',
        name: 'David (Dev)',
        email: 'dev@helenbox.local',
        role: 'ADMIN',
      };
      return;
    }

    throw new UnauthorizedError('Informe o header Authorization: Bearer <token>.');
  };
}
