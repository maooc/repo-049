import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import prisma from '../lib/prisma';

interface TransactionListRequest {
  Querystring: {
    bankAccountId?: string;
    startDate?: string;
    endDate?: string;
    matched?: string;
    page?: string;
    pageSize?: string;
  };
}

export async function transactionsRoutes(fastify: FastifyInstance) {
  fastify.get<TransactionListRequest>(
    '/',
    { preHandler: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { 
        bankAccountId, 
        startDate, 
        endDate, 
        matched,
        page = '1',
        pageSize = '20'
      } = request.query as TransactionListRequest['Querystring'];

      const pageNum = parseInt(page, 10) || 1;
      const sizeNum = parseInt(pageSize, 10) || 20;
      const skip = (pageNum - 1) * sizeNum;

      const where: any = {};

      if (bankAccountId) {
        where.bankAccountId = bankAccountId;
      }

      if (startDate || endDate) {
        where.transactionDate = {};
        if (startDate) {
          where.transactionDate.gte = new Date(startDate);
        }
        if (endDate) {
          where.transactionDate.lte = new Date(endDate + 'T23:59:59.999Z');
        }
      }

      if (matched !== undefined) {
        where.matchResults = matched === 'true' 
          ? { some: { status: 'confirmed' } }
          : { none: { status: 'confirmed' } };
      }

      const [total, transactions] = await Promise.all([
        prisma.bankTransaction.count({ where }),
        prisma.bankTransaction.findMany({
          where,
          skip,
          take: sizeNum,
          orderBy: { transactionDate: 'desc' },
          include: {
            bankAccount: true,
            importBatch: true,
            matchResults: {
              include: {
                businessReceivable: true,
                confirmedBy: {
                  select: { id: true, name: true },
                },
              },
            },
          },
        }),
      ]);

      return reply.send({
        data: transactions,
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
