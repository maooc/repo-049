import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import prisma from '../lib/prisma';
import { findMatchCandidates } from '../services/matching';
import { JwtPayload } from '../utils/auth';
import { MatchType, MatchStatus, ReceivableStatus } from '@prisma/client';

interface AutoMatchRequest {
  Body: {
    bankTransactionIds?: string[];
    businessReceivableIds?: string[];
  };
}

interface ConfirmMatchRequest {
  Body: {
    matchResultId: string;
  };
}

interface CancelMatchRequest {
  Body: {
    matchResultId: string;
  };
}

interface MatchListRequest {
  Querystring: {
    status?: string;
    page?: string;
    pageSize?: string;
  };
}

export async function matchingRoutes(fastify: FastifyInstance) {
  fastify.post<AutoMatchRequest>(
    '/auto',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { bankTransactionIds, businessReceivableIds } = request.body as AutoMatchRequest['Body'];

      const transactionWhere: any = {
        matchResults: {
          none: {
            status: {
              in: [MatchStatus.confirmed, MatchStatus.candidate],
            },
          },
        },
      };

      if (bankTransactionIds && bankTransactionIds.length > 0) {
        transactionWhere.id = { in: bankTransactionIds };
      }

      const receivableWhere: any = {
        status: ReceivableStatus.open,
      };

      if (businessReceivableIds && businessReceivableIds.length > 0) {
        receivableWhere.id = { in: businessReceivableIds };
      }

      const [transactions, receivables] = await Promise.all([
        prisma.bankTransaction.findMany({
          where: transactionWhere,
        }),
        prisma.businessReceivable.findMany({
          where: receivableWhere,
        }),
      ]);

      const candidates = findMatchCandidates(transactions, receivables);

      const createdCandidates = [];
      for (const candidate of candidates) {
        try {
          const existing = await prisma.matchResult.findUnique({
            where: {
              bankTransactionId_businessReceivableId: {
                bankTransactionId: candidate.bankTransaction.id,
                businessReceivableId: candidate.businessReceivable.id,
              },
            },
          });

          if (existing) {
            continue;
          }

          const result = await prisma.matchResult.create({
            data: {
              bankTransactionId: candidate.bankTransaction.id,
              businessReceivableId: candidate.businessReceivable.id,
              matchType: candidate.matchType,
              score: candidate.score,
              status: MatchStatus.candidate,
            },
            include: {
              bankTransaction: true,
              businessReceivable: true,
            },
          });

          createdCandidates.push({
            ...result,
            reasons: candidate.reasons,
          });
        } catch (error) {
          console.error('创建匹配候选失败:', error);
        }
      }

      return reply.send({
        message: '自动匹配完成',
        totalCandidates: createdCandidates.length,
        candidates: createdCandidates,
      });
    }
  );

  fastify.get<MatchListRequest>(
    '/',
    { preHandler: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { status, page = '1', pageSize = '20' } = request.query as MatchListRequest['Querystring'];

      const pageNum = parseInt(page, 10) || 1;
      const sizeNum = parseInt(pageSize, 10) || 20;
      const skip = (pageNum - 1) * sizeNum;

      const where: any = {};

      if (status) {
        where.status = status;
      }

      const [total, matchResults] = await Promise.all([
        prisma.matchResult.count({ where }),
        prisma.matchResult.findMany({
          where,
          skip,
          take: sizeNum,
          orderBy: { createdAt: 'desc' },
          include: {
            bankTransaction: true,
            businessReceivable: true,
            confirmedBy: {
              select: { id: true, name: true, username: true },
            },
          },
        }),
      ]);

      return reply.send({
        data: matchResults,
        pagination: {
          page: pageNum,
          pageSize: sizeNum,
          total,
          totalPages: Math.ceil(total / sizeNum),
        },
      });
    }
  );

  fastify.post<ConfirmMatchRequest>(
    '/confirm',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { matchResultId } = request.body as ConfirmMatchRequest['Body'];
      const user = request.user as JwtPayload;

      if (!matchResultId) {
        return reply.code(400).send({
          error: '参数错误',
          message: 'matchResultId 不能为空',
        });
      }

      const result = await prisma.$transaction(async (tx) => {
        const matchResult = await tx.matchResult.findUnique({
          where: { id: matchResultId },
          include: {
            businessReceivable: true,
          },
        });

        if (!matchResult) {
          throw new Error('匹配结果不存在');
        }

        if (matchResult.status === MatchStatus.confirmed) {
          throw new Error('该匹配已确认');
        }

        if (matchResult.status === MatchStatus.cancelled) {
          throw new Error('该匹配已取消');
        }

        const updatedMatch = await tx.matchResult.update({
          where: { id: matchResultId },
          data: {
            status: MatchStatus.confirmed,
            confirmedById: user.userId,
            confirmedAt: new Date(),
          },
          include: {
            bankTransaction: true,
            businessReceivable: true,
            confirmedBy: {
              select: { id: true, name: true },
            },
          },
        });

        const newMatchedAmount = matchResult.businessReceivable.matchedAmount
          .plus(matchResult.businessReceivable.amount);

        let newStatus: ReceivableStatus = ReceivableStatus.reconciled;
        if (newMatchedAmount.lessThan(matchResult.businessReceivable.amount)) {
          newStatus = ReceivableStatus.partial;
        }

        await tx.businessReceivable.update({
          where: { id: matchResult.businessReceivableId },
          data: {
            matchedAmount: newMatchedAmount,
            status: newStatus,
          },
        });

        return updatedMatch;
      });

      return reply.send({
        message: '匹配确认成功',
        matchResult: result,
      });
    }
  );

  fastify.post<CancelMatchRequest>(
    '/cancel',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { matchResultId } = request.body as CancelMatchRequest['Body'];

      if (!matchResultId) {
        return reply.code(400).send({
          error: '参数错误',
          message: 'matchResultId 不能为空',
        });
      }

      const result = await prisma.$transaction(async (tx) => {
        const matchResult = await tx.matchResult.findUnique({
          where: { id: matchResultId },
          include: {
            businessReceivable: true,
          },
        });

        if (!matchResult) {
          throw new Error('匹配结果不存在');
        }

        if (matchResult.status === MatchStatus.cancelled) {
          throw new Error('该匹配已取消');
        }

        const updatedMatch = await tx.matchResult.update({
          where: { id: matchResultId },
          data: {
            status: MatchStatus.cancelled,
          },
          include: {
            bankTransaction: true,
            businessReceivable: true,
          },
        });

        if (matchResult.status === MatchStatus.confirmed) {
          const newMatchedAmount = matchResult.businessReceivable.matchedAmount
            .minus(matchResult.businessReceivable.amount);

          let newStatus: ReceivableStatus = ReceivableStatus.open;
          if (newMatchedAmount.greaterThan(0)) {
            newStatus = ReceivableStatus.partial;
          }

          await tx.businessReceivable.update({
            where: { id: matchResult.businessReceivableId },
            data: {
              matchedAmount: newMatchedAmount,
              status: newStatus,
            },
          });
        }

        return updatedMatch;
      });

      return reply.send({
        message: '匹配取消成功',
        matchResult: result,
      });
    }
  );
}
