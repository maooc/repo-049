import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('开始 Seed 数据...');

  const saltRounds = 10;
  
  const adminPassword = await bcrypt.hash('admin123', saltRounds);
  const financePassword = await bcrypt.hash('finance123', saltRounds);
  const viewerPassword = await bcrypt.hash('viewer123', saltRounds);

  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: adminPassword,
      role: UserRole.admin,
      name: '系统管理员',
    },
  });
  console.log('创建用户: admin (密码: admin123)');

  const finance = await prisma.user.upsert({
    where: { username: 'finance' },
    update: {},
    create: {
      username: 'finance',
      passwordHash: financePassword,
      role: UserRole.finance,
      name: '财务人员',
    },
  });
  console.log('创建用户: finance (密码: finance123)');

  const viewer = await prisma.user.upsert({
    where: { username: 'viewer' },
    update: {},
    create: {
      username: 'viewer',
      passwordHash: viewerPassword,
      role: UserRole.viewer,
      name: '查看用户',
    },
  });
  console.log('创建用户: viewer (密码: viewer123)');

  const bankAccount1 = await prisma.bankAccount.upsert({
    where: { accountNumber: '6222021202001234567' },
    update: {},
    create: {
      accountNumber: '6222021202001234567',
      bankName: '中国工商银行',
      accountName: '某某科技有限公司',
      currency: 'CNY',
      isActive: true,
    },
  });
  console.log('创建银行账户: 中国工商银行');

  const bankAccount2 = await prisma.bankAccount.upsert({
    where: { accountNumber: '6217003810009876543' },
    update: {},
    create: {
      accountNumber: '6217003810009876543',
      bankName: '中国建设银行',
      accountName: '某某科技有限公司',
      currency: 'CNY',
      isActive: true,
    },
  });
  console.log('创建银行账户: 中国建设银行');

  const receivable1 = await prisma.businessReceivable.upsert({
    where: { invoiceNo: 'INV-2024-001' },
    update: {},
    create: {
      invoiceNo: 'INV-2024-001',
      customerName: '阿里巴巴集团控股有限公司',
      customerAccount: '6222081202008888888',
      amount: 50000.00,
      invoiceDate: new Date('2024-05-01'),
      dueDate: new Date('2024-06-01'),
      remark: '2024年5月服务费',
    },
  });
  console.log('创建应收单: INV-2024-001 - 阿里巴巴');

  const receivable2 = await prisma.businessReceivable.upsert({
    where: { invoiceNo: 'INV-2024-002' },
    update: {},
    create: {
      invoiceNo: 'INV-2024-002',
      customerName: '腾讯科技(深圳)有限公司',
      customerAccount: '6217003810007777777',
      amount: 35000.00,
      invoiceDate: new Date('2024-05-05'),
      dueDate: new Date('2024-06-05'),
      remark: '2024年5月技术咨询费',
    },
  });
  console.log('创建应收单: INV-2024-002 - 腾讯科技');

  const receivable3 = await prisma.businessReceivable.upsert({
    where: { invoiceNo: 'INV-2024-003' },
    update: {},
    create: {
      invoiceNo: 'INV-2024-003',
      customerName: '字节跳动有限公司',
      customerAccount: '6228480010006666666',
      amount: 125000.00,
      invoiceDate: new Date('2024-05-10'),
      dueDate: new Date('2024-06-10'),
      remark: '2024年Q2软件服务费',
    },
  });
  console.log('创建应收单: INV-2024-003 - 字节跳动');

  const receivable4 = await prisma.businessReceivable.upsert({
    where: { invoiceNo: 'INV-2024-004' },
    update: {},
    create: {
      invoiceNo: 'INV-2024-004',
      customerName: '京东集团股份有限公司',
      customerAccount: '6222021202005555555',
      amount: 8900.00,
      invoiceDate: new Date('2024-05-15'),
      dueDate: new Date('2024-06-15'),
      remark: '2024年5月办公用品采购',
    },
  });
  console.log('创建应收单: INV-2024-004 - 京东集团');

  console.log('\n========================');
  console.log('Seed 数据创建完成!');
  console.log('========================\n');
  console.log('默认用户:');
  console.log('  - admin / admin123 (管理员)');
  console.log('  - finance / finance123 (财务)');
  console.log('  - viewer / viewer123 (查看)');
  console.log('\n银行账户:');
  console.log('  - 中国工商银行: 6222021202001234567');
  console.log('  - 中国建设银行: 6217003810009876543');
  console.log('\n应收单:');
  console.log('  - INV-2024-001: 阿里巴巴 - ￥50,000.00');
  console.log('  - INV-2024-002: 腾讯科技 - ￥35,000.00');
  console.log('  - INV-2024-003: 字节跳动 - ￥125,000.00');
  console.log('  - INV-2024-004: 京东集团 - ￥8,900.00');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
