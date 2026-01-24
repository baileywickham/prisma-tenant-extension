import { AsyncLocalStorage } from 'node:async_hooks';
/**
 * Creates a tenant context using AsyncLocalStorage for storing tenant information
 * across async operations.
 *
 * @example
 * ```typescript
 * const tenantContext = createTenantContext<{
 *   organizationId: string;
 *   workspaceId?: string;
 * }>();
 *
 * // In Express middleware
 * app.use((req, res, next) => {
 *   tenantContext.run({ organizationId: req.orgId }, next);
 * });
 *
 * // Access context in nested calls
 * const tenant = tenantContext.requireStore();
 * console.log(tenant.organizationId);
 * ```
 */
export function createTenantContext() {
    const storage = new AsyncLocalStorage();
    return {
        storage,
        run(store, callback) {
            return storage.run(store, callback);
        },
        getStore() {
            return storage.getStore();
        },
        requireStore() {
            const store = storage.getStore();
            if (!store) {
                throw new Error('No tenant context found. Ensure you are running within a tenantContext.run() callback.');
            }
            return store;
        },
    };
}
//# sourceMappingURL=context.js.map