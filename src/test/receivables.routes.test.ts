import { FastifyInstance } from 'fastify';
import prisma from '../lib/prisma';
import { UserRole } from '@prisma/client';
import { buildTestServer, createTestUser, getUserToken, cleanUpTestData, generateTestInvoiceNo } from './utils';

describe('POST /api/receivables - 应收单创建接口', () => {
  let app: FastifyInstance;
  let financeToken: string;
  let adminToken: string;
  let viewerToken: string;

  beforeAll(async () => {
    app = await buildTestServer();
    
    const financeUser = await createTestUser('test-finance', UserRole.finance);
    const adminUser = await createTestUser('test-admin', UserRole.admin);
    const viewerUser = await createTestUser('test-viewer', UserRole.viewer);
    
    financeToken = await getUserToken(app, financeUser.id, financeUser.username, financeUser.role);
    adminToken = await getUserToken(app, adminUser.id, adminUser.username, adminUser.role);
    viewerToken = await getUserToken(app, viewerUser.id, viewerUser.username, viewerUser.role);
  });

  afterAll(async () => {
    await cleanUpTestData();
    await app.close();
  });

  describe('成功创建应收单', () => {
    it('应该使用财务人员权限成功创建应收单', async () => {
      const invoiceNo = generateTestInvoiceNo();
      const testData = {
        invoiceNo,
        customerName: '测试客户',
        customerAccount: '1234567890',
        amount: 1000.00,
        invoiceDate: '2024-05-01',
        dueDate: '2024-06-01',
        remark: '测试应收单',
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(201);
      const responseData = JSON.parse(response.payload);
      expect(responseData.invoiceNo).toBe(testData.invoiceNo);
      expect(responseData.customerName).toBe(testData.customerName);
      expect(responseData.status).toBe('open');

      const dbReceivable = await prisma.businessReceivable.findUnique({
        where: { invoiceNo: testData.invoiceNo },
      });
      expect(dbReceivable).not.toBeNull();
      expect(dbReceivable?.customerName).toBe(testData.customerName);
    });

    it('应该使用管理员权限成功创建应收单', async () => {
      const invoiceNo = generateTestInvoiceNo();
      const testData = {
        invoiceNo,
        customerName: '管理员测试客户',
        amount: 5000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${adminToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(201);
      const responseData = JSON.parse(response.payload);
      expect(responseData.invoiceNo).toBe(testData.invoiceNo);
    });
  });

  describe('必填字段验证', () => {
    it('应该在缺少 invoiceNo 时返回 400 错误', async () => {
      const testData = {
        customerName: '测试客户',
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
      expect(responseData.message).toContain('invoiceNo、customerName 和 amount 为必填项');
    });

    it('应该在缺少 customerName 时返回 400 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
      expect(responseData.message).toContain('invoiceNo、customerName 和 amount 为必填项');
    });

    it('应该在缺少 amount 时返回 400 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
      expect(responseData.message).toContain('invoiceNo、customerName 和 amount 为必填项');
    });

    it('应该在 invoiceNo 为空字符串时返回 400 错误', async () => {
      const testData = {
        invoiceNo: '',
        customerName: '测试客户',
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
    });
  });

  describe('金额验证', () => {
    it('应该在金额为 0 时返回 400 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: 0,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
      expect(responseData.message).toBe('金额必须大于 0');
    });

    it('应该在金额为负数时返回 400 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: -100.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(400);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('参数错误');
      expect(responseData.message).toBe('金额必须大于 0');
    });

    it('应该成功创建金额为正数的应收单', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: 0.01,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(201);
    });
  });

  describe('重复发票号冲突', () => {
    it('应该在 invoiceNo 已存在时返回 409 错误', async () => {
      const invoiceNo = generateTestInvoiceNo();
      const testData = {
        invoiceNo,
        customerName: '测试客户',
        amount: 1000.00,
      };

      const firstResponse = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: testData,
      });
      expect(firstResponse.statusCode).toBe(201);

      const secondResponse = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${financeToken}`,
        },
        payload: {
          ...testData,
          customerName: '另一个客户',
        },
      });

      expect(secondResponse.statusCode).toBe(409);
      const responseData = JSON.parse(secondResponse.payload);
      expect(responseData.error).toBe('已存在');
      expect(responseData.message).toContain(invoiceNo);
      expect(responseData.message).toContain('已存在');

      const dbReceivable = await prisma.businessReceivable.findUnique({
        where: { invoiceNo },
      });
      expect(dbReceivable?.customerName).toBe('测试客户');
    });
  });

  describe('权限控制', () => {
    it('应该在 viewer 尝试创建时返回 403 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: `Bearer ${viewerToken}`,
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(403);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('权限不足');
      expect(responseData.message).toContain('需要财务或管理员权限');

      const dbReceivable = await prisma.businessReceivable.findUnique({
        where: { invoiceNo: testData.invoiceNo },
      });
      expect(dbReceivable).toBeNull();
    });

    it('应该在未提供认证令牌时返回 401 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        payload: testData,
      });

      expect(response.statusCode).toBe(401);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('未授权访问');
      expect(responseData.message).toBe('请先登录');
    });

    it('应该在使用无效令牌时返回 401 错误', async () => {
      const testData = {
        invoiceNo: generateTestInvoiceNo(),
        customerName: '测试客户',
        amount: 1000.00,
      };

      const response = await app.inject({
        method: 'POST',
        url: '/api/receivables',
        headers: {
          authorization: 'Bearer invalid-token-12345',
        },
        payload: testData,
      });

      expect(response.statusCode).toBe(401);
      const responseData = JSON.parse(response.payload);
      expect(responseData.error).toBe('未授权访问');
      expect(responseData.message).toBe('请先登录');
    });
  });
});
