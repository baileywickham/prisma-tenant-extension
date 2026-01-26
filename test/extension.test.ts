import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from './generated/client/index.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import path from 'node:path';
import { createTenantContext, createTenantExtension } from '../dist/index.js';

// Create tenant context
const tenantContext = createTenantContext<{
  organizationId: string;
  workspaceId?: string;
}>();

// Create the adapter
const adapter = new PrismaBetterSqlite3({
  url: `file:${path.join(import.meta.dirname, 'prisma/test.db')}`,
});

// Create base client
const basePrisma = new PrismaClient({ adapter });

// Create extended client with tenant isolation
const prisma = basePrisma.$extends(
  createTenantExtension({
    context: tenantContext,
    tenantField: 'organizationId',
    secondaryTenantField: 'workspaceId',
    modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
    modelsWithSecondaryTenant: new Set(['Post']),
  })
);

// Test data IDs
const ORG_1_ID = 'org_1';
const ORG_2_ID = 'org_2';
const WORKSPACE_1_ID = 'ws_1';
const WORKSPACE_2_ID = 'ws_2';

describe('prisma-tenant-extension', () => {
  beforeAll(async () => {
    // Clean up and seed test data
    await basePrisma.post.deleteMany();
    await basePrisma.user.deleteMany();
    await basePrisma.workspace.deleteMany();
    await basePrisma.organization.deleteMany();
    await basePrisma.auditLog.deleteMany();

    // Create organizations
    await basePrisma.organization.createMany({
      data: [
        { id: ORG_1_ID, name: 'Org 1' },
        { id: ORG_2_ID, name: 'Org 2' },
      ],
    });

    // Create workspaces
    await basePrisma.workspace.createMany({
      data: [
        { id: WORKSPACE_1_ID, name: 'Workspace 1', organizationId: ORG_1_ID },
        { id: WORKSPACE_2_ID, name: 'Workspace 2', organizationId: ORG_1_ID },
      ],
    });

    // Create users
    await basePrisma.user.createMany({
      data: [
        { id: 'user_1', email: 'user1@org1.com', name: 'User 1', organizationId: ORG_1_ID },
        { id: 'user_2', email: 'user2@org1.com', name: 'User 2', organizationId: ORG_1_ID },
        { id: 'user_3', email: 'user3@org2.com', name: 'User 3', organizationId: ORG_2_ID },
      ],
    });

    // Create posts
    await basePrisma.post.createMany({
      data: [
        { id: 'post_1', title: 'Post 1', organizationId: ORG_1_ID, workspaceId: WORKSPACE_1_ID, authorId: 'user_1' },
        { id: 'post_2', title: 'Post 2', organizationId: ORG_1_ID, workspaceId: WORKSPACE_2_ID, authorId: 'user_1' },
        { id: 'post_3', title: 'Post 3', organizationId: ORG_1_ID, workspaceId: WORKSPACE_1_ID, authorId: 'user_2' },
        { id: 'post_4', title: 'Post 4', organizationId: ORG_2_ID, workspaceId: null, authorId: 'user_3' },
      ],
    });

    // Create audit logs (no tenant fields)
    await basePrisma.auditLog.createMany({
      data: [
        { id: 'log_1', action: 'login', details: 'User logged in' },
        { id: 'log_2', action: 'logout', details: 'User logged out' },
      ],
    });
  });

  afterAll(async () => {
    await basePrisma.$disconnect();
  });

  describe('findMany with tenant context', () => {
    it('filters users by organizationId', async () => {
      const users = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.findMany();
      });

      expect(users).toHaveLength(2);
      expect(users.every((u) => u.organizationId === ORG_1_ID)).toBe(true);
    });

    it('filters posts by organizationId and workspaceId', async () => {
      const posts = await tenantContext.run(
        { organizationId: ORG_1_ID, workspaceId: WORKSPACE_1_ID },
        async () => {
          return prisma.post.findMany();
        }
      );

      expect(posts).toHaveLength(2);
      expect(posts.every((p) => p.organizationId === ORG_1_ID)).toBe(true);
      expect(posts.every((p) => p.workspaceId === WORKSPACE_1_ID)).toBe(true);
    });

    it('returns empty when no matching tenant data', async () => {
      const users = await tenantContext.run({ organizationId: 'nonexistent' }, async () => {
        return prisma.user.findMany();
      });

      expect(users).toHaveLength(0);
    });
  });

  describe('findFirst with tenant context', () => {
    it('filters by tenant', async () => {
      const user = await tenantContext.run({ organizationId: ORG_2_ID }, async () => {
        return prisma.user.findFirst();
      });

      expect(user).not.toBeNull();
      expect(user?.organizationId).toBe(ORG_2_ID);
    });
  });

  describe('count with tenant context', () => {
    it('counts only tenant records', async () => {
      const count = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.count();
      });

      expect(count).toBe(2);
    });
  });

  describe('findUnique with tenant context', () => {
    it('returns record when it belongs to tenant', async () => {
      const user = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.findUnique({ where: { id: 'user_1' } });
      });

      expect(user).not.toBeNull();
      expect(user?.id).toBe('user_1');
      expect(user?.organizationId).toBe(ORG_1_ID);
    });

    it('returns null when record belongs to different tenant', async () => {
      const user = await tenantContext.run({ organizationId: ORG_2_ID }, async () => {
        return prisma.user.findUnique({ where: { id: 'user_1' } });
      });

      // user_1 belongs to ORG_1, not ORG_2
      expect(user).toBeNull();
    });
  });

  describe('findUniqueOrThrow with tenant context', () => {
    it('returns record when it belongs to tenant', async () => {
      const user = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.findUniqueOrThrow({ where: { id: 'user_1' } });
      });

      expect(user.id).toBe('user_1');
      expect(user.organizationId).toBe(ORG_1_ID);
    });

    it('throws when record belongs to different tenant', async () => {
      await expect(
        tenantContext.run({ organizationId: ORG_2_ID }, async () => {
          return prisma.user.findUniqueOrThrow({ where: { id: 'user_1' } });
        })
      ).rejects.toThrow();
    });
  });

  describe('findFirstOrThrow with tenant context', () => {
    it('returns record when tenant has data', async () => {
      const user = await tenantContext.run({ organizationId: ORG_2_ID }, async () => {
        return prisma.user.findFirstOrThrow();
      });

      expect(user.organizationId).toBe(ORG_2_ID);
    });

    it('throws when tenant has no data', async () => {
      await expect(
        tenantContext.run({ organizationId: 'nonexistent' }, async () => {
          return prisma.user.findFirstOrThrow();
        })
      ).rejects.toThrow();
    });
  });

  describe('aggregate with tenant context', () => {
    it('aggregates only tenant records', async () => {
      const result = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.aggregate({
          _count: true,
        });
      });

      expect(result._count).toBe(2);
    });
  });

  describe('groupBy with tenant context', () => {
    it('groups only tenant records', async () => {
      const result = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.post.groupBy({
          by: ['workspaceId'],
          _count: true,
        });
      });

      // ORG_1 has posts in WORKSPACE_1 (2 posts) and WORKSPACE_2 (1 post)
      expect(result).toHaveLength(2);
      const ws1Group = result.find((g) => g.workspaceId === WORKSPACE_1_ID);
      const ws2Group = result.find((g) => g.workspaceId === WORKSPACE_2_ID);
      expect(ws1Group?._count).toBe(2);
      expect(ws2Group?._count).toBe(1);
    });
  });

  describe('escape hatches', () => {
    it('skipTenantCheck bypasses primary tenant filter', async () => {
      const users = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.findMany({ skipTenantCheck: true });
      });

      // Should return all users from all orgs
      expect(users).toHaveLength(3);
    });

    it('skipSecondaryTenantCheck bypasses secondary tenant filter only', async () => {
      const posts = await tenantContext.run(
        { organizationId: ORG_1_ID, workspaceId: WORKSPACE_1_ID },
        async () => {
          return prisma.post.findMany({ skipSecondaryTenantCheck: true });
        }
      );

      // Should return all posts from org 1 (any workspace)
      expect(posts).toHaveLength(3);
      expect(posts.every((p) => p.organizationId === ORG_1_ID)).toBe(true);
    });

    it('both skip flags bypass all tenant filters', async () => {
      const posts = await tenantContext.run(
        { organizationId: ORG_1_ID, workspaceId: WORKSPACE_1_ID },
        async () => {
          return prisma.post.findMany({ skipTenantCheck: true, skipSecondaryTenantCheck: true });
        }
      );

      // Should return all posts
      expect(posts).toHaveLength(4);
    });
  });

  describe('models without tenant fields', () => {
    it('does not filter models without tenant field', async () => {
      const logs = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.auditLog.findMany();
      });

      // AuditLog has no organizationId, so should return all
      expect(logs).toHaveLength(2);
    });
  });

  describe('queries outside tenant context', () => {
    it('throws error when querying tenant-scoped model without context', () => {
      // Query without wrapping in tenantContext.run() should throw synchronously
      expect(() => prisma.user.findMany()).toThrow(
        'No tenant context found for model "User". Wrap your code in tenantContext.run() or use { skipTenantCheck: true } to bypass.'
      );
    });
  });

  describe('throwOnMissingTenantId: false', () => {
    // Create a separate client with throwOnMissingTenantId: false
    const prismaNoThrow = basePrisma.$extends(
      createTenantExtension({
        context: tenantContext,
        tenantField: 'organizationId',
        secondaryTenantField: 'workspaceId',
        modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
        modelsWithSecondaryTenant: new Set(['Post']),
        throwOnMissingTenantId: false,
      })
    );

    it('does not throw when querying tenant-scoped model without context', async () => {
      // Query without wrapping in tenantContext.run() should NOT throw
      const users = await prismaNoThrow.user.findMany();
      // Should return all users since no tenant filter is applied
      expect(users).toHaveLength(3);
    });

    it('still applies tenant filter when context is provided', async () => {
      const users = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prismaNoThrow.user.findMany();
      });

      expect(users).toHaveLength(2);
      expect(users.every((u) => u.organizationId === ORG_1_ID)).toBe(true);
    });
  });

  describe('onMissingTenantContext callback', () => {
    it('calls callback with model name when querying without context', async () => {
      const calledWith: string[] = [];
      const prismaWithCallback = basePrisma.$extends(
        createTenantExtension({
          context: tenantContext,
          tenantField: 'organizationId',
          modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
          throwOnMissingTenantId: false,
          onMissingTenantContext: (modelName) => calledWith.push(modelName),
        })
      );

      await prismaWithCallback.user.findMany();
      expect(calledWith).toEqual(['User']);

      await prismaWithCallback.post.findMany();
      expect(calledWith).toEqual(['User', 'Post']);
    });

    it('does not call callback when context is provided', async () => {
      const calledWith: string[] = [];
      const prismaWithCallback = basePrisma.$extends(
        createTenantExtension({
          context: tenantContext,
          tenantField: 'organizationId',
          modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
          throwOnMissingTenantId: false,
          onMissingTenantContext: (modelName) => calledWith.push(modelName),
        })
      );

      await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        await prismaWithCallback.user.findMany();
      });

      expect(calledWith).toEqual([]);
    });

    it('does not call callback when skipTenantCheck is used', async () => {
      const calledWith: string[] = [];
      const prismaWithCallback = basePrisma.$extends(
        createTenantExtension({
          context: tenantContext,
          tenantField: 'organizationId',
          modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
          throwOnMissingTenantId: false,
          onMissingTenantContext: (modelName) => calledWith.push(modelName),
        })
      );

      await prismaWithCallback.user.findMany({ skipTenantCheck: true });
      expect(calledWith).toEqual([]);
    });

    it('does not call callback for models without tenant field', async () => {
      const calledWith: string[] = [];
      const prismaWithCallback = basePrisma.$extends(
        createTenantExtension({
          context: tenantContext,
          tenantField: 'organizationId',
          modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
          throwOnMissingTenantId: false,
          onMissingTenantContext: (modelName) => calledWith.push(modelName),
        })
      );

      await prismaWithCallback.auditLog.findMany();
      expect(calledWith).toEqual([]);
    });
  });

  describe('update operations', () => {
    it('updateMany respects tenant context', async () => {
      const result = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        // This should only update posts in ORG_1
        return prisma.post.updateMany({
          where: { title: { contains: 'Post' } },
          data: { published: true },
        });
      });

      // Only posts 1, 2, 3 belong to ORG_1
      expect(result.count).toBe(3);

      // Reset
      await basePrisma.post.updateMany({ data: { published: false } });
    });

    it('single update respects tenant context', async () => {
      // Create a test user to update
      await basePrisma.user.create({
        data: { id: 'user_update_test', email: 'update@test.com', name: 'Update Test', organizationId: ORG_1_ID },
      });

      // Try to update from wrong tenant - should throw (record not found)
      await expect(
        tenantContext.run({ organizationId: ORG_2_ID }, async () => {
          return prisma.user.update({
            where: { id: 'user_update_test' },
            data: { name: 'Updated Name' },
          });
        })
      ).rejects.toThrow();

      // Update from correct tenant - should succeed
      const updated = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.update({
          where: { id: 'user_update_test' },
          data: { name: 'Updated Name' },
        });
      });

      expect(updated.name).toBe('Updated Name');

      // Clean up
      await basePrisma.user.delete({ where: { id: 'user_update_test' } });
    });
  });

  describe('delete operations', () => {
    it('deleteMany respects tenant context', async () => {
      // Create a test post to delete
      await basePrisma.post.create({
        data: {
          id: 'post_to_delete',
          title: 'Delete Me',
          organizationId: ORG_1_ID,
          workspaceId: WORKSPACE_1_ID,
          authorId: 'user_1',
        },
      });

      const result = await tenantContext.run({ organizationId: ORG_2_ID }, async () => {
        return prisma.post.deleteMany({ where: { id: 'post_to_delete' } });
      });

      // Should not delete because it belongs to ORG_1, not ORG_2
      expect(result.count).toBe(0);

      // Clean up
      await basePrisma.post.delete({ where: { id: 'post_to_delete' } });
    });

    it('single delete respects tenant context', async () => {
      // Create a test user to delete
      await basePrisma.user.create({
        data: { id: 'user_delete_test', email: 'delete@test.com', name: 'Delete Test', organizationId: ORG_1_ID },
      });

      // Try to delete from wrong tenant - should throw (record not found)
      await expect(
        tenantContext.run({ organizationId: ORG_2_ID }, async () => {
          return prisma.user.delete({ where: { id: 'user_delete_test' } });
        })
      ).rejects.toThrow();

      // Verify record still exists
      const stillExists = await basePrisma.user.findUnique({ where: { id: 'user_delete_test' } });
      expect(stillExists).not.toBeNull();

      // Delete from correct tenant - should succeed
      const deleted = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.delete({ where: { id: 'user_delete_test' } });
      });

      expect(deleted.id).toBe('user_delete_test');

      // Verify record is deleted
      const shouldBeNull = await basePrisma.user.findUnique({ where: { id: 'user_delete_test' } });
      expect(shouldBeNull).toBeNull();
    });
  });

  describe('upsert operations', () => {
    it('upsert update respects tenant context', async () => {
      // Create a test user
      await basePrisma.user.create({
        data: { id: 'user_upsert_test', email: 'upsert@test.com', name: 'Upsert Test', organizationId: ORG_1_ID },
      });

      // Upsert from wrong tenant - should create new record (can't find existing)
      const result = await tenantContext.run({ organizationId: ORG_2_ID }, async () => {
        return prisma.user.upsert({
          where: { id: 'user_upsert_test' },
          update: { name: 'Updated via Upsert' },
          create: { id: 'user_upsert_test_new', email: 'upsert-new@test.com', name: 'New Upsert', organizationId: ORG_2_ID },
        });
      });

      // Should have created a new record since it couldn't find the ORG_1 record
      expect(result.id).toBe('user_upsert_test_new');
      expect(result.organizationId).toBe(ORG_2_ID);

      // Original record should be unchanged
      const original = await basePrisma.user.findUnique({ where: { id: 'user_upsert_test' } });
      expect(original?.name).toBe('Upsert Test');

      // Clean up
      await basePrisma.user.deleteMany({
        where: { id: { in: ['user_upsert_test', 'user_upsert_test_new'] } },
      });
    });

    it('upsert from correct tenant updates existing record', async () => {
      // Create a test user
      await basePrisma.user.create({
        data: { id: 'user_upsert_correct', email: 'upsert-correct@test.com', name: 'Original Name', organizationId: ORG_1_ID },
      });

      // Upsert from correct tenant - should update
      const result = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.upsert({
          where: { id: 'user_upsert_correct' },
          update: { name: 'Updated Name' },
          create: { id: 'user_upsert_correct', email: 'upsert-correct@test.com', name: 'Should Not See This', organizationId: ORG_1_ID },
        });
      });

      expect(result.id).toBe('user_upsert_correct');
      expect(result.name).toBe('Updated Name');

      // Clean up
      await basePrisma.user.delete({ where: { id: 'user_upsert_correct' } });
    });

    it('upsert injects tenant into create data', async () => {
      // Upsert a non-existent record - should create with tenant fields
      const result = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.user.upsert({
          where: { id: 'user_upsert_create' },
          update: { name: 'Should Not Update' },
          create: { id: 'user_upsert_create', email: 'upsert-create@test.com', name: 'Created via Upsert', organizationId: ORG_1_ID },
        });
      });

      expect(result.id).toBe('user_upsert_create');
      expect(result.name).toBe('Created via Upsert');
      expect(result.organizationId).toBe(ORG_1_ID);

      // Clean up
      await basePrisma.user.delete({ where: { id: 'user_upsert_create' } });
    });
  });

  describe('combining with existing where clauses', () => {
    it('merges tenant filter with existing where', async () => {
      const posts = await tenantContext.run({ organizationId: ORG_1_ID }, async () => {
        return prisma.post.findMany({
          where: { title: { contains: '1' } },
        });
      });

      expect(posts).toHaveLength(1);
      expect(posts[0].title).toBe('Post 1');
      expect(posts[0].organizationId).toBe(ORG_1_ID);
    });
  });
});
