import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from './generated/client/index.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import path from 'node:path';
import { createTenantContext, createTenantExtension } from '../dist/index.js';

// Test data IDs
const ORG_1_ID = 'org_1';
const ORG_2_ID = 'org_2';

// Simulate Express-like middleware chain
const tenantContext = createTenantContext<{
  organizationId: string;
}>();

const adapter = new PrismaBetterSqlite3({
  url: `file:${path.join(import.meta.dirname, 'prisma/test.db')}`,
});

const basePrisma = new PrismaClient({ adapter });

const prisma = basePrisma.$extends(
  createTenantExtension({
    context: tenantContext,
    tenantField: 'organizationId',
    modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
  })
);

// Helper function that wraps a handler in tenant context
function withTenantContext<T>(
  orgId: string,
  handler: () => Promise<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    tenantContext.run({ organizationId: orgId }, () => {
      handler().then(resolve).catch(reject);
    });
  });
}

describe('Express middleware pattern', () => {
  beforeAll(async () => {
    // Ensure test data exists using upsert to avoid conflicts with parallel tests
    await basePrisma.organization.upsert({
      where: { id: ORG_1_ID },
      update: {},
      create: { id: ORG_1_ID, name: 'Org 1' },
    });

    await basePrisma.organization.upsert({
      where: { id: ORG_2_ID },
      update: {},
      create: { id: ORG_2_ID, name: 'Org 2' },
    });

    await basePrisma.user.upsert({
      where: { id: 'user_1' },
      update: {},
      create: { id: 'user_1', email: 'user1@org1.com', name: 'User 1', organizationId: ORG_1_ID },
    });

    await basePrisma.user.upsert({
      where: { id: 'user_2' },
      update: {},
      create: { id: 'user_2', email: 'user2@org1.com', name: 'User 2', organizationId: ORG_1_ID },
    });

    await basePrisma.user.upsert({
      where: { id: 'user_3' },
      update: {},
      create: { id: 'user_3', email: 'user3@org2.com', name: 'User 3', organizationId: ORG_2_ID },
    });
  });

  afterAll(async () => {
    await basePrisma.$disconnect();
  });

  it('filters by organization using helper', async () => {
    const users = await withTenantContext('org_1', async () => {
      return prisma.user.findMany();
    });

    expect(users.length).toBe(2);
    expect(users.every((u) => u.organizationId === 'org_1')).toBe(true);
  });

  it('filters by different organizations', async () => {
    const org1Users = await withTenantContext('org_1', async () => {
      return prisma.user.findMany();
    });

    const org2Users = await withTenantContext('org_2', async () => {
      return prisma.user.findMany();
    });

    expect(org1Users.length).toBe(2);
    expect(org2Users.length).toBe(1);
    expect(org1Users.every((u) => u.organizationId === 'org_1')).toBe(true);
    expect(org2Users.every((u) => u.organizationId === 'org_2')).toBe(true);
  });

  it('async/await style with run() also works', async () => {
    // This pattern uses async/await directly which is the cleanest
    const result = await tenantContext.run({ organizationId: 'org_1' }, async () => {
      return prisma.user.findMany();
    });

    expect(result.length).toBe(2);
    expect(result.every((u) => u.organizationId === 'org_1')).toBe(true);
  });

  it('skipTenantCheck returns all records', async () => {
    const allUsers = await withTenantContext('org_1', async () => {
      return prisma.user.findMany({ skipTenantCheck: true });
    });

    expect(allUsers.length).toBe(3);
  });
});
