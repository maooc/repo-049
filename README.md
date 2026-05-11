# BE-037 银行流水导入与自动对账系统

银行流水导入与自动对账系统 MVP，用于将银行流水与客户应收单进行智能匹配和对账。

## 技术栈

- **Node.js** - 运行时
- **Fastify** - Web 框架
- **Prisma** - ORM
- **PostgreSQL** - 数据库
- **TypeScript** - 类型安全
- **JWT** - 认证

## 数据表设计 (6张)

| 表名 | 说明 |
|------|------|
| `users` | 用户表 (admin/finance/viewer) |
| `bank_accounts` | 银行账户表 |
| `import_batches` | 导入批次表 |
| `bank_transactions` | 银行流水表 (含唯一 fingerprint) |
| `business_receivables` | 客户应收单表 |
| `match_results` | 匹配结果表 (含审计字段) |

## API 清单 (11个)

| 序号 | API | 方法 | 说明 | 权限 |
|------|-----|------|------|------|
| 1 | `/api/auth/login` | POST | 登录 | 公开 |
| 2 | `/api/import/preview` | POST | 上传 CSV 预检 | finance/admin |
| 3 | `/api/import/confirm` | POST | 确认导入批次 | finance/admin |
| 4 | `/api/transactions` | GET | 流水列表 | 已登录 |
| 5 | `/api/receivables` | POST | 创建应收单 | finance/admin |
| 6 | `/api/receivables` | GET | 应收单列表 | 已登录 |
| 7 | `/api/matching/auto` | POST | 自动匹配 | finance/admin |
| 8 | `/api/matching` | GET | 查看匹配候选/结果 | 已登录 |
| 9 | `/api/matching/confirm` | POST | 人工确认匹配 | finance/admin |
| 10 | `/api/matching/cancel` | POST | 取消匹配 | finance/admin |
| 11 | `/api/summary` | GET | 对账汇总 | 已登录 |

## 快速开始

### 前置要求

- Docker

### 1. 构建镜像

```bash
docker build -t bank-reconciliation .
```

### 2. 启动容器

```bash
docker run -d -p 18049:3000 --name bank-reconciliation-container bank-reconciliation
```

服务将在 `http://localhost:18049` 启动。

容器会自动完成：
- 启动 PostgreSQL 数据库
- 运行数据库迁移
- 初始化 Seed 数据
- 启动 Web 服务

## 默认用户

| 用户名 | 密码 | 角色 |
|--------|------|------|
| `admin` | `admin123` | 管理员 |
| `finance` | `finance123` | 财务 |
| `viewer` | `viewer123` | 查看者 |

## CSV 格式

标准银行流水 CSV 格式：

```csv
交易日期,交易流水号,对方账号,对方户名,交易金额,账户余额,交易类型,摘要
2024-05-10,TRX202405100001,6222081202008888888,阿里巴巴集团控股有限公司,50000.00,150000.00,收款,2024年5月服务费
```

示例文件位于：`examples/sample_bank_transactions.csv`

## 核心特性

### 1. 幂等导入

- 每条银行流水通过 `bank_account_number + transaction_date + transaction_no + amount` 生成唯一的 `fingerprint`
- `bank_transactions.fingerprint` 数据库唯一约束
- 重复导入时返回清晰的错误信息

### 2. 匹配审计

- `match_results` 表记录：
  - `match_type`: 匹配方式 (auto/manual)
  - `score`: 匹配分数
  - `status`: 状态 (candidate/confirmed/cancelled)
  - `confirmed_by`: 确认人
  - `confirmed_at`: 确认时间

### 3. 简单可解释的匹配算法

- **条件1**: 金额完全匹配 (50分)
- **条件2**: 对方户名包含客户名称 (50分)
- 两个条件都满足时生成匹配候选

## 验收步骤

### 步骤 1: 登录

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "finance",
    "password": "finance123"
  }'
```

保存返回的 `token` 用于后续请求。

### 步骤 2: 上传 CSV 预检

```bash
curl -X POST "http://localhost:3000/api/import/preview?bankAccountId=<银行账户ID>" \
  -H "Authorization: Bearer <your-token>" \
  -F "file=@examples/sample_bank_transactions.csv"
```

响应应包含：
- `valid: true`
- `totalRows: 5`
- `newRows: 5`

### 步骤 3: 确认导入批次

```bash
curl -X POST http://localhost:3000/api/import/confirm \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "previewId": "<previewId-from-step-2>",
    "bankAccountId": "<银行账户ID>"
  }'
```

### 步骤 4: 查看流水列表

```bash
curl -X GET http://localhost:3000/api/transactions \
  -H "Authorization: Bearer <your-token>"
```

应能看到刚导入的 5 条流水。

### 步骤 5: 重复导入被拒绝

重复执行步骤 2，响应应显示：
- `duplicateFingerprints` 包含已存在的流水号
- `valid: false`

### 步骤 6: 自动匹配

```bash
curl -X POST http://localhost:3000/api/matching/auto \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

系统将根据"金额相等 + 对方户名包含客户名"规则自动生成匹配候选。

### 步骤 7: 查看匹配候选

```bash
curl -X GET "http://localhost:3000/api/matching?status=candidate" \
  -H "Authorization: Bearer <your-token>"
```

应能看到 4 个匹配候选（阿里巴巴、腾讯、字节跳动、京东）。

### 步骤 8: 人工确认匹配

```bash
curl -X POST http://localhost:3000/api/matching/confirm \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "matchResultId": "<match-result-id>"
  }'
```

确认后：
- `match_results.status` 变为 `confirmed`
- `business_receivables.status` 变为 `reconciled`

### 步骤 9: 查看应收单状态

```bash
curl -X GET http://localhost:3000/api/receivables \
  -H "Authorization: Bearer <your-token>"
```

已确认匹配的应收单 `status` 应为 `reconciled`。

### 步骤 10: 取消匹配

```bash
curl -X POST http://localhost:3000/api/matching/cancel \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "matchResultId": "<match-result-id>"
  }'
```

取消后：
- `match_results.status` 变为 `cancelled`
- `business_receivables.status` 恢复为 `open`

### 步骤 11: 对账汇总

```bash
curl -X GET http://localhost:3000/api/summary \
  -H "Authorization: Bearer <your-token>"
```

返回对账概览：
- 流水统计（总数/已匹配/未匹配/匹配率）
- 应收单统计（总数/open/reconciled/partial）
- 匹配统计（confirmed/candidate/cancelled）
- 银行账户列表

## 项目结构

```
.
├── prisma/
│   ├── schema.prisma      # 数据库模型
│   └── seed.ts            # 种子数据
├── src/
│   ├── index.ts           # 应用入口
│   ├── config.ts          # 配置
│   ├── lib/
│   │   └── prisma.ts      # Prisma 客户端
│   ├── routes/
│   │   ├── auth.routes.ts      # 认证路由
│   │   ├── import.routes.ts    # 导入路由
│   │   ├── transactions.routes.ts  # 流水路由
│   │   ├── receivables.routes.ts   # 应收单路由
│   │   ├── matching.routes.ts      # 匹配路由
│   │   └── summary.routes.ts       # 汇总路由
│   ├── services/
│   │   ├── csvParser.ts       # CSV 解析
│   │   └── matching.ts         # 匹配算法
│   └── utils/
│       ├── auth.ts         # 认证工具
│       └── fingerprint.ts  # 指纹生成
├── examples/
│   └── sample_bank_transactions.csv  # 示例 CSV
├── Dockerfile
├── entrypoint.sh
├── package.json
└── tsconfig.json
```

## 可用命令

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 构建生产版本 |
| `npm start` | 启动生产服务器 |
| `npm run prisma:generate` | 生成 Prisma Client |
| `npm run prisma:migrate` | 运行数据库迁移 |
| `npm run prisma:seed` | 初始化种子数据 |
| `npm run prisma:studio` | 启动 Prisma Studio (数据库可视化) |

## 许可证

MIT
