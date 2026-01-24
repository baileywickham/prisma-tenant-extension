import { Prisma } from '@prisma/client/extension';
import { detectModelsWithField } from './introspection.js';
/**
 * Query operations that support WHERE clauses
 */
const QUERY_OPERATIONS = [
    'findUnique',
    'findUniqueOrThrow',
    'findFirst',
    'findFirstOrThrow',
    'findMany',
    'count',
    'aggregate',
    'groupBy',
];
/**
 * Mutation operations that support WHERE clauses
 */
const MUTATION_OPERATIONS = [
    'update',
    'updateMany',
    'delete',
    'deleteMany',
    'upsert',
];
/**
 * All operations that can have tenant filters applied
 */
const ALL_OPERATIONS = [...QUERY_OPERATIONS, ...MUTATION_OPERATIONS];
/**
 * Operations that require a unique identifier at the top level of the WHERE clause.
 * For these operations, we spread tenant conditions directly instead of wrapping in AND.
 */
const UNIQUE_WHERE_OPERATIONS = new Set([
    'findUnique',
    'findUniqueOrThrow',
    'update',
    'delete',
    'upsert',
]);
/**
 * Merges tenant conditions into an existing WHERE clause.
 * Uses different strategies based on operation type.
 */
function mergeWhere(existingWhere, tenantConditions, operation) {
    if (!existingWhere) {
        return tenantConditions;
    }
    // For operations requiring unique identifiers (findUnique, update, delete, upsert),
    // spread tenant conditions directly to preserve the unique field at top level
    if (UNIQUE_WHERE_OPERATIONS.has(operation)) {
        return {
            ...existingWhere,
            ...tenantConditions,
        };
    }
    // For other operations (findMany, findFirst, count, etc.), use AND for safety
    // If existing where has AND, add to it
    if (Array.isArray(existingWhere.AND)) {
        return {
            ...existingWhere,
            AND: [...existingWhere.AND, tenantConditions],
        };
    }
    // Otherwise, combine with AND
    return {
        AND: [existingWhere, tenantConditions],
    };
}
/**
 * Creates a Prisma extension that automatically injects tenant filters into queries.
 *
 * @example
 * ```typescript
 * import { createTenantContext, createTenantExtension } from 'prisma-tenant-extension';
 *
 * const tenantContext = createTenantContext<{
 *   organizationId: string;
 *   workspaceId?: string;
 * }>();
 *
 * const tenantExtension = createTenantExtension({
 *   context: tenantContext,
 *   tenantField: 'organizationId',
 *   secondaryTenantField: 'workspaceId',
 * });
 *
 * const prisma = new PrismaClient().$extends(tenantExtension);
 *
 * // Queries are automatically filtered
 * await prisma.post.findMany(); // WHERE organizationId = '...'
 *
 * // Use escape hatches when needed
 * await prisma.post.findMany({ skipTenantCheck: true });
 * ```
 */
export function createTenantExtension(config) {
    const { context, tenantField, secondaryTenantField, modelsWithTenant: explicitModelsWithTenant, modelsWithSecondaryTenant: explicitModelsWithSecondaryTenant, } = config;
    // Debug: log the context identity
    console.log('[ext] received context debugId:', context._debugId);
    // Cached model sets - populated lazily on first query
    let cachedModelsWithTenant = explicitModelsWithTenant ?? null;
    let cachedModelsWithSecondaryTenant = explicitModelsWithSecondaryTenant ?? null;
    /**
     * Gets the set of models with the primary tenant field
     */
    function getModelsWithTenant(client) {
        if (!cachedModelsWithTenant) {
            cachedModelsWithTenant = detectModelsWithField(client, tenantField);
        }
        return cachedModelsWithTenant;
    }
    /**
     * Gets the set of models with the secondary tenant field
     */
    function getModelsWithSecondaryTenant(client) {
        if (!secondaryTenantField) {
            return new Set();
        }
        if (!cachedModelsWithSecondaryTenant) {
            cachedModelsWithSecondaryTenant = detectModelsWithField(client, secondaryTenantField);
        }
        return cachedModelsWithSecondaryTenant;
    }
    /**
     * Injects tenant filters into the query arguments (mutates args in place)
     */
    function injectTenantFilters(model, operation, args, client) {
        const store = context.getStore();
        // Extract and remove escape hatch flags
        const skipTenantCheck = args.skipTenantCheck;
        const skipSecondaryTenantCheck = args.skipSecondaryTenantCheck;
        delete args.skipTenantCheck;
        delete args.skipSecondaryTenantCheck;
        // If no tenant context, return (allows queries outside tenant context)
        if (!store) {
            return;
        }
        const modelsWithTenant = getModelsWithTenant(client);
        const modelsWithSecondaryTenant = getModelsWithSecondaryTenant(client);
        const hasTenantField = modelsWithTenant.has(model);
        const hasSecondaryTenantField = modelsWithSecondaryTenant.has(model);
        // Build the tenant filter conditions
        const tenantConditions = {};
        if (hasTenantField && !skipTenantCheck) {
            const tenantValue = store[tenantField];
            if (tenantValue !== undefined) {
                tenantConditions[tenantField] = tenantValue;
            }
        }
        if (hasSecondaryTenantField && !skipSecondaryTenantCheck) {
            if (secondaryTenantField) {
                const secondaryValue = store[secondaryTenantField];
                if (secondaryValue !== undefined) {
                    tenantConditions[secondaryTenantField] = secondaryValue;
                }
            }
        }
        // If no conditions to add, return
        if (Object.keys(tenantConditions).length === 0) {
            return;
        }
        // Mutate the args in place to maintain type compatibility
        if (operation === 'upsert') {
            // Upsert has 'where', 'create', and 'update'
            args.where = mergeWhere(args.where, tenantConditions, operation);
            // Also inject into create to ensure new records have tenant fields
            if (args.create && typeof args.create === 'object') {
                Object.assign(args.create, tenantConditions);
            }
        }
        else {
            // Standard find/update/delete/aggregate/count/groupBy operations
            args.where = mergeWhere(args.where, tenantConditions, operation);
        }
    }
    // Use function-style extension for cleaner types
    return Prisma.defineExtension((client) => {
        return client.$extends({
            name: 'prisma-tenant-extension',
            query: {
                $allOperations({ model, operation, args, query }) {
                    // Only process operations that support WHERE clauses
                    if (!model || !ALL_OPERATIONS.includes(operation)) {
                        return query(args);
                    }
                    // Debug logging
                    const store = context.getStore();
                    const rawStore = context.storage.getStore();
                    const modelsWithTenant = getModelsWithTenant(client);
                    console.log(`[tenant-ext] model=${model}, store=${JSON.stringify(store)}, rawStore=${JSON.stringify(rawStore)}, debugId=${context._debugId}`);
                    // Mutate args in place to inject tenant filters
                    injectTenantFilters(model, operation, args, client);
                    console.log(`[tenant-ext] args.where=${JSON.stringify(args.where)}`);
                    return query(args);
                },
            },
        });
    });
}
//# sourceMappingURL=extension.js.map