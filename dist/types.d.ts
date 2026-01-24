import type { AsyncLocalStorage } from 'node:async_hooks';
/**
 * Tenant context interface that wraps AsyncLocalStorage
 */
export interface TenantContext<T> {
    /** The underlying AsyncLocalStorage instance */
    storage: AsyncLocalStorage<T>;
    /**
     * Run an async callback with the given tenant store.
     *
     * IMPORTANT: The callback MUST be an async function to ensure proper
     * context propagation. This is required because Prisma uses custom
     * thenables (PrismaPromise) which don't preserve AsyncLocalStorage
     * context. Using async/await forces native Promise handling.
     *
     * @example
     * ```typescript
     * // ✅ Correct - async callback
     * await tenantContext.run({ orgId }, async () => {
     *   return await prisma.user.findMany();
     * });
     *
     * // ❌ Wrong - sync callback returning thenable (context will be lost)
     * tenantContext.run({ orgId }, () => prisma.user.findMany());
     * ```
     */
    run: <R>(store: T, callback: () => Promise<R>) => Promise<R>;
    /** Get the current store, or undefined if not in a context */
    getStore: () => T | undefined;
    /** Get the current store, throwing if not in a context */
    requireStore: () => T;
}
/**
 * Configuration for the tenant extension
 */
export interface TenantExtensionConfig<T> {
    /** The tenant context created by createTenantContext */
    context: TenantContext<T>;
    /** The primary tenant field name (e.g., 'organizationId') */
    tenantField: keyof T & string;
    /** Optional secondary tenant field name (e.g., 'workspaceId') */
    secondaryTenantField?: keyof T & string;
    /**
     * Explicit set of model names that have the primary tenant field.
     * If not provided, will be auto-detected via Prisma DMMF at runtime.
     */
    modelsWithTenant?: Set<string>;
    /**
     * Explicit set of model names that have the secondary tenant field.
     * If not provided, will be auto-detected via Prisma DMMF at runtime.
     */
    modelsWithSecondaryTenant?: Set<string>;
}
/**
 * Extended query arguments with tenant check flags
 */
export interface TenantQueryArgs {
    /** Skip the primary tenant check for this query */
    skipTenantCheck?: boolean;
    /** Skip the secondary tenant check for this query */
    skipSecondaryTenantCheck?: boolean;
}
/**
 * Prisma DMMF model field representation
 */
export interface DMMFField {
    name: string;
    kind: string;
    type: string;
    isRequired: boolean;
    isList: boolean;
    isUnique: boolean;
    isId: boolean;
}
/**
 * Prisma DMMF model representation
 */
export interface DMMFModel {
    name: string;
    fields: DMMFField[];
}
/**
 * Prisma DMMF data model representation (Prisma 7+)
 */
export interface DMMFDatamodel {
    models: Record<string, DMMFModel>;
}
/**
 * Prisma client with DMMF access
 */
export interface PrismaClientWithDMMF {
    _runtimeDataModel?: DMMFDatamodel;
    _baseDmmf?: {
        datamodel: DMMFDatamodel;
    };
}
//# sourceMappingURL=types.d.ts.map