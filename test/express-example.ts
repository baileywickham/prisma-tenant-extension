/**
 * Express Example - Multi-tenant API with prisma-tenant-extension
 *
 * This demonstrates how to use the tenant extension with Express.js
 * to automatically isolate data between organizations.
 */

import express, { Request, Response, NextFunction } from 'express';
import { PrismaClient } from './generated/client/index.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import path from 'node:path';
import { createTenantContext, createTenantExtension } from '../dist/index.js';

// 1. Create the tenant context
const tenantContext = createTenantContext<{
  organizationId: string;
  workspaceId?: string;
  userId?: string;
}>();

// 2. Create Prisma client with tenant extension
const adapter = new PrismaBetterSqlite3({
  url: `file:${path.join(import.meta.dirname, 'prisma/test.db')}`,
});

const basePrisma = new PrismaClient({ adapter });

const prisma = basePrisma.$extends(
  createTenantExtension({
    context: tenantContext,
    tenantField: 'organizationId',
    secondaryTenantField: 'workspaceId',
    modelsWithTenant: new Set(['User', 'Post', 'Workspace']),
    modelsWithSecondaryTenant: new Set(['Post']),
  })
);

// 3. Create Express app
const app = express();
app.use(express.json());

// 4. Tenant middleware - extracts tenant info from headers
// In a real app, you'd extract this from JWT tokens or session
//
// IMPORTANT: The middleware must ensure the async handler completes within
// the tenant context. We use an async callback pattern here.
function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  const organizationId = req.headers['x-organization-id'];
  const workspaceId = req.headers['x-workspace-id'];
  const userId = req.headers['x-user-id'];

  if (!organizationId || typeof organizationId !== 'string') {
    res.status(400).json({ error: 'x-organization-id header is required' });
    return;
  }

  // Run the rest of the request within the tenant context
  // The key is that next() is called synchronously within run(),
  // and any async operations in subsequent middleware/routes
  // will maintain the context through the promise chain.
  tenantContext.run(
    {
      organizationId,
      workspaceId: typeof workspaceId === 'string' ? workspaceId : undefined,
      userId: typeof userId === 'string' ? userId : undefined,
    },
    () => {
      next();
    }
  );
}

// 5. Routes - all queries are automatically filtered by tenant

// Get all users in the current organization
app.get('/api/users', tenantMiddleware, async (_req: Request, res: Response) => {
  const users = await prisma.user.findMany();
  res.json(users);
});

// Get all posts in the current organization (and workspace if specified)
app.get('/api/posts', tenantMiddleware, async (_req: Request, res: Response) => {
  const posts = await prisma.post.findMany({
    include: { author: true },
  });
  res.json(posts);
});

// Get posts from all workspaces in the organization (skip secondary tenant)
app.get('/api/posts/all-workspaces', tenantMiddleware, async (_req: Request, res: Response) => {
  const posts = await prisma.post.findMany({
    skipSecondaryTenantCheck: true,
    include: { author: true, workspace: true },
  });
  res.json(posts);
});

// Create a new post
app.post('/api/posts', tenantMiddleware, async (req: Request, res: Response) => {
  const { title, content, authorId } = req.body;
  const store = tenantContext.requireStore();

  const post = await prisma.post.create({
    data: {
      title,
      content,
      authorId,
      organizationId: store.organizationId,
      workspaceId: store.workspaceId,
    },
  });
  res.status(201).json(post);
});

// Admin route - get all users across all organizations
// No tenant middleware, and we use skipTenantCheck
app.get('/api/admin/users', async (_req: Request, res: Response) => {
  // In a real app, you'd have admin authentication here
  const users = await prisma.user.findMany({ skipTenantCheck: true });
  res.json(users);
});

// Health check (no tenant required)
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// Error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server (only if run directly)
const PORT = process.env.PORT || 3000;

if (import.meta.url === `file://${process.argv[1]}`) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log('\nExample requests:');
    console.log(`  curl -H "x-organization-id: org_1" http://localhost:${PORT}/api/users`);
    console.log(`  curl -H "x-organization-id: org_1" -H "x-workspace-id: ws_1" http://localhost:${PORT}/api/posts`);
    console.log(`  curl http://localhost:${PORT}/api/admin/users`);
  });
}

export { app, prisma, tenantContext };
