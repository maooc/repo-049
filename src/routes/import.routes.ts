import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import prisma from '../lib/prisma';
import { parseStandardCsv, ParsedTransaction } from '../services/csvParser';
import { generateFingerprint } from '../utils/fingerprint';
import { JwtPayload } from '../utils/auth';
import { MultipartFile } from '@fastify/multipart';

interface PreflightResponse {
  valid: boolean;
  totalRows: number;
  validRows: number;
  errorRows: number;
  errors: { row: number; message: string }[];
  duplicateFingerprints: string[];
  sampleData: ParsedTransaction[];
}

interface PreviewImportRequest {
  Querystring: {
    bankAccountId: string;
  };
}

interface ConfirmImportRequest {
  Body: {
    previewId: string;
    bankAccountId: string;
  };
}

const previews = new Map<string, {
  transactions: ParsedTransaction[];
  bankAccountId: string;
  fileName: string;
  fileSize: number;
  createdAt: Date;
}>();

export async function importRoutes(fastify: FastifyInstance) {
  fastify.post<PreviewImportRequest>(
    '/preview',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { bankAccountId } = request.query as PreviewImportRequest['Querystring'];
      
      if (!bankAccountId) {
        return reply.code(400).send({
          error: '参数错误',
          message: 'bankAccountId 不能为空',
        });
      }

      const bankAccount = await prisma.bankAccount.findUnique({
        where: { id: bankAccountId },
      });

      if (!bankAccount) {
        return reply.code(404).send({
          error: '不存在',
          message: '银行账户不存在',
        });
      }

      const data = await request.file();
      if (!data) {
        return reply.code(400).send({
          error: '参数错误',
          message: '请上传 CSV 文件',
        });
      }

      const buffer = await data.toBuffer();
      const content = buffer.toString('utf-8');
      const fileName = data.filename || 'unknown.csv';
      const fileSize = buffer.length;

      let transactions: ParsedTransaction[];
      try {
        transactions = await parseStandardCsv(content);
      } catch (error) {
        return reply.code(400).send({
          error: '解析失败',
          message: `CSV 解析失败: ${(error as Error).message}`,
        });
      }

      const validTransactions = transactions.filter(t => t.errors.length === 0);
      const errorTransactions = transactions.filter(t => t.errors.length > 0);

      const existingFingerprints = new Set<string>();
      if (validTransactions.length > 0) {
        const fingerprints = validTransactions.map(t => 
          generateFingerprint({
            bankAccountNumber: bankAccount.accountNumber,
            transactionDate: t.transactionDate,
            transactionNo: t.transactionNo,
            amount: t.amount,
          })
        );

        const existing = await prisma.bankTransaction.findMany({
          where: { fingerprint: { in: fingerprints } },
          select: { fingerprint: true },
        });

        existing.forEach(e => existingFingerprints.add(e.fingerprint));
      }

      const duplicateFingerprints = validTransactions
        .filter(t => {
          const fp = generateFingerprint({
            bankAccountNumber: bankAccount.accountNumber,
            transactionDate: t.transactionDate,
            transactionNo: t.transactionNo,
            amount: t.amount,
          });
          return existingFingerprints.has(fp);
        })
        .map(t => t.transactionNo);

      const errors: { row: number; message: string }[] = [];
      errorTransactions.forEach(t => {
        t.errors.forEach(e => {
          errors.push({ row: t.rowIndex, message: e });
        });
      });

      const previewId = `preview_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      previews.set(previewId, {
        transactions: validTransactions.filter(t => {
          const fp = generateFingerprint({
            bankAccountNumber: bankAccount.accountNumber,
            transactionDate: t.transactionDate,
            transactionNo: t.transactionNo,
            amount: t.amount,
          });
          return !existingFingerprints.has(fp);
        }),
        bankAccountId,
        fileName,
        fileSize,
        createdAt: new Date(),
      });

      setTimeout(() => {
        previews.delete(previewId);
      }, 10 * 60 * 1000);

      const response: PreflightResponse = {
        valid: errors.length === 0 && duplicateFingerprints.length === 0,
        totalRows: transactions.length,
        validRows: validTransactions.length - duplicateFingerprints.length,
        errorRows: errorTransactions.length,
        errors,
        duplicateFingerprints,
        sampleData: transactions.slice(0, 5),
      };

      return reply.send({
        previewId,
        fileName,
        ...response,
        newRows: validTransactions.length - duplicateFingerprints.length,
      });
    }
  );

  fastify.post<ConfirmImportRequest>(
    '/confirm',
    { preHandler: [fastify.authenticateFinance] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { previewId, bankAccountId } = request.body as ConfirmImportRequest['Body'];
      const user = request.user as JwtPayload;

      if (!previewId || !bankAccountId) {
        return reply.code(400).send({
          error: '参数错误',
          message: 'previewId 和 bankAccountId 不能为空',
        });
      }

      const preview = previews.get(previewId);
      if (!preview) {
        return reply.code(400).send({
          error: '预览过期',
          message: '预览已过期，请重新上传 CSV',
        });
      }

      const bankAccount = await prisma.bankAccount.findUnique({
        where: { id: bankAccountId },
      });

      if (!bankAccount) {
        return reply.code(404).send({
          error: '不存在',
          message: '银行账户不存在',
        });
      }

      if (preview.transactions.length === 0) {
        return reply.code(400).send({
          error: '无数据',
          message: '没有可导入的有效流水',
        });
      }

      const batchNumber = `BATCH_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;

      const result = await prisma.$transaction(async (tx) => {
        const batch = await tx.importBatch.create({
          data: {
            batchNumber,
            bankAccountId,
            fileName: preview.fileName,
            fileSize: preview.fileSize,
            totalRows: preview.transactions.length,
            validRows: preview.transactions.length,
            status: 'imported',
            importedBy: user.userId,
            importedAt: new Date(),
          },
        });

        const transactions = [];
        for (const t of preview.transactions) {
          const fingerprint = generateFingerprint({
            bankAccountNumber: bankAccount.accountNumber,
            transactionDate: t.transactionDate,
            transactionNo: t.transactionNo,
            amount: t.amount,
          });

          transactions.push({
            importBatchId: batch.id,
            bankAccountId,
            transactionDate: t.transactionDate,
            transactionNo: t.transactionNo,
            oppositeAccount: t.oppositeAccount || null,
            oppositeName: t.oppositeName || null,
            amount: t.amount,
            balance: t.balance,
            transactionType: t.transactionType || null,
            remark: t.remark || null,
            fingerprint,
          });
        }

        let createdCount = 0;
        for (const txData of transactions) {
          try {
            await tx.bankTransaction.create({ data: txData });
            createdCount++;
          } catch (error: any) {
            if (error.code === 'P2002' && error.meta?.target?.includes('fingerprint')) {
              continue;
            }
            throw error;
          }
        }

        previews.delete(previewId);

        return { batch, createdCount };
      });

      return reply.send({
        message: '导入成功',
        batchId: result.batch.id,
        batchNumber: result.batch.batchNumber,
        importedRows: result.createdCount,
      });
    }
  );
}
