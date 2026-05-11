import { FastifyInstance } from 'fastify';
import prisma from '../lib/prisma';
import { UserRole } from '@prisma/client';
import fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { config } from '../config';
import { authRoutes } from '../routes/auth.routes';
import { importRoutes } from '../routes/import.routes';
import { transactionsRoutes } from '../routes/transactions.routes';
import { receivablesRoutes } from '../routes/receivables.routes';
import { matchingRoutes } from '../routes/matching.routes';
import { summaryRoutes } from '../routes/summary.routes';
import bcrypt from 'bcrypt';

export async function buildTestServer(): Promise<FastifyInstance> {
  const app = fastify({
    logger: {
      level: 'info',
    },
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(jwt, {
    secret: config.jwtSecret,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024,
    },
  });

  app.decorate('authenticate', async (request: any, reply: any) => {
    try {
      const payload = await request.jwtVerify();
      request.user = payload;
    } catch (error) {
      reply.code(401).send({ error: '未授权访问', message: '请先登录' });
    }
  });

  app.decorate('authenticateFinance', async (request: any, reply: any) => {
    try {
      const payload = await request.jwtVerify();
      request.user = payload;
      
      if (![UserRole.finance, UserRole.admin].includes(payload.role)) {
        reply.code(403).send({ error: '权限不足', message: '需要财务或管理员权限' });
      }
    } catch (error: any) {
      if (error.code && error.code.startsWith('FST_JWT_')) {
        reply.code(401).send({ error: '未授权访问', message: '请先登录' });
      } else {
        throw error;
      }
    }
  });

  app.register(authRoutes, { prefix: '/api/auth' });
  app.register(importRoutes, { prefix: '/api/import' });
  app.register(transactionsRoutes, { prefix: '/api/transactions' });
  app.register(receivablesRoutes, { prefix: '/api/receivables' });
  app.register(matchingRoutes, { prefix: '/api/matching' });
  app.register(summaryRoutes, { prefix: '/api/summary' });

  return app;
}

export async function createTestUser(username: string, role: UserRole, password: string = 'test123') {
  const saltRounds = 10;
  const passwordHash = await bcrypt.hash(password, saltRounds);
  
  return prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      username,
      passwordHash,
      role,
      name: `Test ${role}`,
    },
  });
}

export async function getUserToken(app: FastifyInstance, userId: string, username: string, role: UserRole): Promise<string> {
  return app.jwt.sign({
    userId,
    username,
    role,
  }, { expiresIn: '1h' });
}

export async function cleanUpTestData() {
  await prisma.matchResult.deleteMany({});
  await prisma.businessReceivable.deleteMany({
    where: {
      invoiceNo: {
        startsWith: 'TEST-',
      },
    },
  });
}

export function generateTestInvoiceNo(): string {
  return `TEST-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}
