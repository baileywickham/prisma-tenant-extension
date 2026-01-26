import { Prisma } from '@prisma/client/extension';
import { detectModelsWithField } from './introspection.js';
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
 * This extension uses MODEL extensions (not query extensions) to ensure that
 * tenant context is captured synchronously when the method is called, before
 * any Promise/thenable machinery runs. This avoids AsyncLocalStorage context
 * loss issues with Prisma's custom PrismaPromise thenable.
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
    const { context, tenantField, secondaryTenantField, modelsWithTenant: explicitModelsWithTenant, modelsWithSecondaryTenant: explicitModelsWithSecondaryTenant, throwOnMissingTenantId = true, onMissingTenantContext, } = config;
    // Cached model sets - populated lazily on first query
    let cachedModelsWithTenant = explicitModelsWithTenant ?? null;
    let cachedModelsWithSecondaryTenant = explicitModelsWithSecondaryTenant ?? null;
    let clientForIntrospection = null;
    /**
     * Gets the set of models with the primary tenant field
     */
    function getModelsWithTenant() {
        if (!cachedModelsWithTenant && clientForIntrospection) {
            cachedModelsWithTenant = detectModelsWithField(clientForIntrospection, tenantField);
        }
        return cachedModelsWithTenant ?? new Set();
    }
    /**
     * Gets the set of models with the secondary tenant field
     */
    function getModelsWithSecondaryTenant() {
        if (!secondaryTenantField) {
            return new Set();
        }
        if (!cachedModelsWithSecondaryTenant && clientForIntrospection) {
            cachedModelsWithSecondaryTenant = detectModelsWithField(clientForIntrospection, secondaryTenantField);
        }
        return cachedModelsWithSecondaryTenant ?? new Set();
    }
    /**
     * Builds tenant conditions based on the current context and model.
     * Throws if a tenant-scoped model is queried without context (prevents data leaks).
     */
    function buildTenantConditions(modelName, args) {
        const store = context.getStore();
        // Extract and remove escape hatch flags
        const skipTenantCheck = args.skipTenantCheck || args.dangerIgnoreMultiTenant;
        const skipSecondaryTenantCheck = args.skipSecondaryTenantCheck;
        delete args.skipTenantCheck;
        delete args.dangerIgnoreMultiTenant;
        delete args.skipSecondaryTenantCheck;
        const modelsWithTenant = getModelsWithTenant();
        const modelsWithSecondaryTenant = getModelsWithSecondaryTenant();
        const hasTenantField = modelsWithTenant.has(modelName);
        const hasSecondaryTenantField = modelsWithSecondaryTenant.has(modelName);
        // If model doesn't have tenant fields, no filtering needed
        if (!hasTenantField && !hasSecondaryTenantField) {
            return null;
        }
        // If model has tenant field but no context, throw error (prevents data leaks)
        // Unless explicitly skipped via escape hatch or throwOnMissingTenantId is false
        if (!store) {
            if (hasTenantField && !skipTenantCheck) {
                if (throwOnMissingTenantId) {
                    throw new Error(`No tenant context found for model "${modelName}". ` +
                        `Wrap your code in tenantContext.run() or use { skipTenantCheck: true } to bypass.`);
                }
                onMissingTenantContext?.(modelName);
            }
            return null;
        }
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
        // If no conditions to add, return null
        if (Object.keys(tenantConditions).length === 0) {
            return null;
        }
        return tenantConditions;
    }
    /**
     * Helper function that patches args with tenant filters and calls the original method.
     * This runs SYNCHRONOUSLY when the Prisma method is called, capturing the
     * AsyncLocalStorage context before any Promise machinery runs.
     *
     * NOTE: Returns a PrismaPromise at runtime, but TypeScript types show Promise<...>.
     * Use interactive transactions ($transaction(async (tx) => ...)) instead of
     * array-style transactions ($transaction([...])) for type compatibility.
     */
    function patchHelper(contextProvider, args, fnName) {
        const prismaContext = Prisma.getExtensionContext(contextProvider);
        if (!prismaContext.$name || !prismaContext.$parent) {
            throw new Error('Prisma context missing name or parent');
        }
        const modelName = prismaContext.$name;
        // biome-ignore lint/suspicious/noExplicitAny: patching client
        const original = prismaContext.$parent[modelName];
        const tenantConditions = buildTenantConditions(modelName, args);
        if (!tenantConditions) {
            return original[fnName](args);
        }
        // Inject tenant filters into where clause
        if (fnName === 'upsert') {
            // Upsert has 'where', 'create', and 'update'
            args.where = mergeWhere(args.where, tenantConditions, fnName);
            // Also inject into create to ensure new records have tenant fields
            if (args.create && typeof args.create === 'object') {
                Object.assign(args.create, tenantConditions);
            }
        }
        else {
            args.where = mergeWhere(args.where, tenantConditions, fnName);
        }
        return original[fnName](args);
    }
    // Use function-style extension for cleaner types
    return Prisma.defineExtension((client) => {
        // Store client reference for introspection
        clientForIntrospection = client;
        return client.$extends({
            name: 'prisma-tenant-extension',
            model: {
                $allModels: {
                    aggregate(args) {
                        return patchHelper(this, args, 'aggregate');
                    },
                    count(args) {
                        return patchHelper(this, (args ?? {}), 'count');
                    },
                    delete(args) {
                        return patchHelper(this, args, 'delete');
                    },
                    deleteMany(args) {
                        return patchHelper(this, (args ?? {}), 'deleteMany');
                    },
                    findFirst(args) {
                        return patchHelper(this, (args ?? {}), 'findFirst');
                    },
                    findFirstOrThrow(args) {
                        return patchHelper(this, (args ?? {}), 'findFirstOrThrow');
                    },
                    findMany(args) {
                        return patchHelper(this, (args ?? {}), 'findMany');
                    },
                    findUnique(args) {
                        return patchHelper(this, args, 'findUnique');
                    },
                    findUniqueOrThrow(args) {
                        return patchHelper(this, args, 'findUniqueOrThrow');
                    },
                    groupBy(args) {
                        return patchHelper(this, args, 'groupBy');
                    },
                    update(args) {
                        return patchHelper(this, args, 'update');
                    },
                    updateMany(args) {
                        return patchHelper(this, args, 'updateMany');
                    },
                    upsert(args) {
                        return patchHelper(this, args, 'upsert');
                    },
                },
            },
        });
    });
}
//# sourceMappingURL=extension.js.map