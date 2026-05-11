import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import bcrypt from 'bcrypt';
import prisma from '../lib/prisma';
import { JwtPayload } from '../utils/auth';

interface LoginRequest {
  Body: {
    username: string;
    password: string;
  };
}

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post<LoginRequest>('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const { username, password } = request.body as LoginRequest['Body'];

    if (!username || !password) {
      return reply.code(400).send({
        error: '参数错误',
        message: '用户名和密码不能为空',
      });
    }

    const user = await prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      return reply.code(401).send({
        error: '登录失败',
        message: '用户名或密码错误',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return reply.code(401).send({
        error: '登录失败',
        message: '用户名或密码错误',
      });
    }

    const payload: JwtPayload = {
      userId: user.id,
      username: user.username,
      role: user.role,
    };

    const token = fastify.jwt.sign(payload, { expiresIn: '24h' });

    return reply.send({
      message: '登录成功',
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      },
    });
  });
}
