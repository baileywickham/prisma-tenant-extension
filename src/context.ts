import { AsyncLocalStorage } from 'node:async_hooks';
import type { TenantContext } from './types.js';

/**
 * Creates a tenant context using AsyncLocalStorage for storing tenant information
 * across async operations.
 *
 * IMPORTANT: The `run()` method requires an async callback to ensure proper
 * context propagation with Prisma. This is because Prisma uses custom thenables
 * (PrismaPromise) which don't preserve AsyncLocalStorage context. Using async/await
 * forces native Promise handling which properly preserves the context.
 *
 * @example
 * ```typescript
 * const tenantContext = createTenantContext<{
 *   organizationId: string;
 *   workspaceId?: string;
 * }>();
 *
 * // In Express middleware
 * app.use(async (req, res, next) => {
 *   await tenantContext.run({ organizationId: req.orgId }, async () => {
 *     next();
 *   });
 * });
 *
 * // In request handlers
 * const users = await tenantContext.run({ organizationId }, async () => {
 *   return await prisma.user.findMany();
 * });
 *
 * // Access context in nested calls
 * const tenant = tenantContext.requireStore();
 * console.log(tenant.organizationId);
 * ```
 */
export function createTenantContext<T>(): TenantContext<T> {
  const storage = new AsyncLocalStorage<T>();

  return {
    storage,

    run<R>(store: T, callback: () => Promise<R>): Promise<R> {
      return storage.run(store, callback);
    },

    getStore(): T | undefined {
      return storage.getStore();
    },

    requireStore(): T {
      const store = storage.getStore();
      if (!store) {
        throw new Error(
          'No tenant context found. Ensure you are running within a tenantContext.run() callback.'
        );
      }
      return store;
    },
  };
}
