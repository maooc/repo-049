import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import prisma from '../lib/prisma';
import { JwtPayload } from '../utils/auth';

interface CreateReceivableRequest {
  Body: {
    invoiceNo: string;
    customerName: string;
    customerAccount?: string;
    amount: number;
    invoiceDate?: string;
    dueDate?: string;
    remark?: string;
  };
}

interface ReceivableListRequest {
  Querystring: {
    status?: string;
    customerName?: string;
    page?: string;
    pageSize?: string;
  };
}

export async function receivablesRoutes(fastify: FastifyInstance) {
  fastify.post<CreateReceivableRequest>(
    '/',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const {
        invoiceNo,
        customerName,
        customerAccount,
        amount,
        invoiceDate,
        dueDate,
        remark,
      } = request.body as CreateReceivableRequest['Body'];

      if (!invoiceNo || !customerName || amount === undefined) {
        return reply.code(400).send({
          error: '参数错误',
          message: 'invoiceNo、customerName 和 amount 为必填项',
        });
      }

      if (amount <= 0) {
        return reply.code(400).send({
          error: '参数错误',
          message: '金额必须大于 0',
        });
      }

      const existing = await prisma.businessReceivable.findUnique({
        where: { invoiceNo },
      });

      if (existing) {
        return reply.code(409).send({
          error: '已存在',
          message: `发票号 ${invoiceNo} 已存在`,
        });
      }

      const receivable = await prisma.businessReceivable.create({
        data: {
          invoiceNo,
          customerName,
          customerAccount: customerAccount || null,
          amount,
          invoiceDate: invoiceDate ? new Date(invoiceDate) : null,
          dueDate: dueDate ? new Date(dueDate) : null,
          remark: remark || null,
        },
      });

      return reply.code(201).send(receivable);
    }
  );

  fastify.get<ReceivableListRequest>(
    '/',
    { preHandler: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { 
        status, 
        customerName: customerNameQuery, 
        page = '1', 
        pageSize = '20' 
      } = request.query as ReceivableListRequest['Querystring'];

      const pageNum = parseInt(page, 10) || 1;
      const sizeNum = parseInt(pageSize, 10) || 20;
      const skip = (pageNum - 1) * sizeNum;

      const where: any = {};

      if (status) {
        where.status = status;
      }

      if (customerNameQuery) {
        where.customerName = {
          contains: customerNameQuery,
        };
      }

      const [total, receivables] = await Promise.all([
        prisma.businessReceivable.count({ where }),
        prisma.businessReceivable.findMany({
          where,
          skip,
          take: sizeNum,
          orderBy: { createdAt: 'desc' },
          include: {
            matchResults: {
              include: {
                bankTransaction: true,
                confirmedBy: {
                  select: { id: true, name: true },
                },
              },
            },
          },
        }),
      ]);

      return reply.send({
        data: receivables,
        pagination: {
          page: pageNum,
          pageSize: sizeNum,
          total,
          totalPages: Math.ceil(total / sizeNum),
        },
      });
    }
  );
}
