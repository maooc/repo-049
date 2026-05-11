import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import prisma from '../lib/prisma';
import { ReceivableStatus, MatchStatus } from '@prisma/client';

interface SummaryRequest {
  Querystring: {
    startDate?: string;
    endDate?: string;
  };
}

export async function summaryRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { startDate, endDate } = request.query as SummaryRequest['Querystring'];

      const transactionWhere: any = {};
      const receivableWhere: any = {};
      const matchWhere: any = {};

      if (startDate || endDate) {
        if (startDate) {
          const start = new Date(startDate);
          transactionWhere.transactionDate = { gte: start };
          matchWhere.createdAt = { gte: start };
        }
        if (endDate) {
          const end = new Date(endDate + 'T23:59:59.999Z');
          if (transactionWhere.transactionDate) {
            transactionWhere.transactionDate.lte = end;
          } else {
            transactionWhere.transactionDate = { lte: end };
          }
          if (matchWhere.createdAt) {
            matchWhere.createdAt.lte = end;
          } else {
            matchWhere.createdAt = { lte: end };
          }
        }
      }

      const [
        totalTransactions,
        matchedTransactions,
        unmatchedTransactions,
        totalReceivables,
        openReceivables,
        reconciledReceivables,
        partialReceivables,
        confirmedMatches,
        candidateMatches,
        cancelledMatches,
      ] = await Promise.all([
        prisma.bankTransaction.count({ where: transactionWhere }),
        prisma.bankTransaction.count({
          where: {
            ...transactionWhere,
            matchResults: {
              some: { status: MatchStatus.confirmed },
            },
          },
        }),
        prisma.bankTransaction.count({
          where: {
            ...transactionWhere,
            matchResults: {
              none: { status: MatchStatus.confirmed },
            },
          },
        }),
        prisma.businessReceivable.count({ where: receivableWhere }),
        prisma.businessReceivable.count({
          where: { ...receivableWhere, status: ReceivableStatus.open },
        }),
        prisma.businessReceivable.count({
          where: { ...receivableWhere, status: ReceivableStatus.reconciled },
        }),
        prisma.businessReceivable.count({
          where: { ...receivableWhere, status: ReceivableStatus.partial },
        }),
        prisma.matchResult.count({
          where: { ...matchWhere, status: MatchStatus.confirmed },
        }),
        prisma.matchResult.count({
          where: { ...matchWhere, status: MatchStatus.candidate },
        }),
        prisma.matchResult.count({
          where: { ...matchWhere, status: MatchStatus.cancelled },
        }),
      ]);

      const matchSummary = await prisma.matchResult.findMany({
        where: { ...matchWhere, status: MatchStatus.confirmed },
        include: {
          bankTransaction: true,
          businessReceivable: true,
        },
      });

      let totalMatchedAmount = 0;
      for (const m of matchSummary) {
        totalMatchedAmount += m.businessReceivable.amount.toNumber();
      }

      const bankAccounts = await prisma.bankAccount.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
      });

      return reply.send({
        overview: {
          transactions: {
            total: totalTransactions,
            matched: matchedTransactions,
            unmatched: unmatchedTransactions,
            matchRate: totalTransactions > 0 
              ? Math.round((matchedTransactions / totalTransactions) * 100) 
              : 0,
          },
          receivables: {
            total: totalReceivables,
            open: openReceivables,
            reconciled: reconciledReceivables,
            partial: partialReceivables,
          },
          matches: {
            confirmed: confirmedMatches,
            candidate: candidateMatches,
            cancelled: cancelledMatches,
          },
          amounts: {
            totalMatched: totalMatchedAmount,
          },
        },
        bankAccounts,
      });
    }
  );
}
