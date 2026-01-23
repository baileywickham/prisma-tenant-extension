import type { TenantContext } from './types.js';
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
 * // In middleware
 * app.use((req, res, next) => {
 *   tenantContext.run({ organizationId: req.orgId }, next);
 * });
 *
 * // Later in your code
 * const tenant = tenantContext.requireStore();
 * console.log(tenant.organizationId);
 * ```
 */
export declare function createTenantContext<T>(): TenantContext<T>;
//# sourceMappingURL=context.d.ts.map