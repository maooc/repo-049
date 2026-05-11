import prisma from '../lib/prisma';

beforeAll(async () => {
  console.log('Starting tests...');
});

afterAll(async () => {
  await prisma.$disconnect();
});
