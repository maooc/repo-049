import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { UserRole } from '@prisma/client';

export { UserRole };

export interface JwtPayload {
  userId: string;
  username: string;
  role: UserRole;
}

export async function verifyAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    const payload = await request.jwtVerify() as JwtPayload;
    request.user = payload;
  } catch (error) {
    reply.code(401).send({ error: '未授权访问', message: '请先登录' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await verifyAuth(request, reply);
    if (reply.sent) return;
    
    const user = request.user as JwtPayload;
    if (!allowedRoles.includes(user.role)) {
      reply.code(403).send({ error: '权限不足', message: '您没有权限执行此操作' });
    }
  };
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authenticateFinance: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
