import { Prisma } from '@prisma/client/extension';
import type { TenantExtensionConfig } from './types.js';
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
function mergeWhere(
  existingWhere: Record<string, unknown> | undefined,
  tenantConditions: Record<string, unknown>,
  operation: string
): Record<string, unknown> {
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

interface ArgsWithWhere {
  where?: Record<string, unknown>;
  create?: Record<string, unknown>;
  dangerIgnoreMultiTenant?: boolean;
  skipTenantCheck?: boolean;
  skipSecondaryTenantCheck?: boolean;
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
export function createTenantExtension<T extends object>(
  config: TenantExtensionConfig<T>
) {
  const {
    context,
    tenantField,
    secondaryTenantField,
    modelsWithTenant: explicitModelsWithTenant,
    modelsWithSecondaryTenant: explicitModelsWithSecondaryTenant,
    throwOnMissingTenantId = true,
    onMissingTenantContext,
  } = config;

  // Cached model sets - populated lazily on first query
  let cachedModelsWithTenant: Set<string> | null =
    explicitModelsWithTenant ?? null;
  let cachedModelsWithSecondaryTenant: Set<string> | null =
    explicitModelsWithSecondaryTenant ?? null;
  let clientForIntrospection: unknown = null;

  /**
   * Gets the set of models with the primary tenant field
   */
  function getModelsWithTenant(): Set<string> {
    if (!cachedModelsWithTenant && clientForIntrospection) {
      cachedModelsWithTenant = detectModelsWithField(clientForIntrospection, tenantField);
    }
    return cachedModelsWithTenant ?? new Set();
  }

  /**
   * Gets the set of models with the secondary tenant field
   */
  function getModelsWithSecondaryTenant(): Set<string> {
    if (!secondaryTenantField) {
      return new Set();
    }
    if (!cachedModelsWithSecondaryTenant && clientForIntrospection) {
      cachedModelsWithSecondaryTenant = detectModelsWithField(
        clientForIntrospection,
        secondaryTenantField
      );
    }
    return cachedModelsWithSecondaryTenant ?? new Set();
  }

  /**
   * Builds tenant conditions based on the current context and model.
   * Throws if a tenant-scoped model is queried without context (prevents data leaks).
   */
  function buildTenantConditions(
    modelName: string,
    args: ArgsWithWhere
  ): Record<string, unknown> | null {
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
          throw new Error(
            `No tenant context found for model "${modelName}". ` +
            `Wrap your code in tenantContext.run() or use { skipTenantCheck: true } to bypass.`
          );
        }
        onMissingTenantContext?.(modelName);
      }
      return null;
    }

    // Build the tenant filter conditions
    const tenantConditions: Record<string, unknown> = {};

    if (hasTenantField && !skipTenantCheck) {
      const tenantValue = store[tenantField as keyof T];
      if (tenantValue !== undefined) {
        tenantConditions[tenantField] = tenantValue;
      }
    }

    if (hasSecondaryTenantField && !skipSecondaryTenantCheck) {
      if (secondaryTenantField) {
        const secondaryValue = store[secondaryTenantField as keyof T];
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
  function patchHelper<TContext, TArgs extends ArgsWithWhere>(
    contextProvider: TContext,
    args: TArgs,
    fnName: string
  ): unknown {
    const prismaContext = Prisma.getExtensionContext(contextProvider);
    if (!prismaContext.$name || !prismaContext.$parent) {
      throw new Error('Prisma context missing name or parent');
    }

    const modelName = prismaContext.$name;
    // biome-ignore lint/suspicious/noExplicitAny: patching client
    const original: any = prismaContext.$parent[modelName as keyof typeof prismaContext.$parent];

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
    } else {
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
          aggregate<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'aggregate'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'aggregate'>> {
            return patchHelper(this, args as ArgsWithWhere, 'aggregate') as Promise<Prisma.Result<TModel, TArgs, 'aggregate'>>;
          },

          count<TModel, TArgs>(
            this: TModel,
            args?: Prisma.Exact<TArgs, Prisma.Args<TModel, 'count'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'count'>> {
            return patchHelper(this, (args ?? {}) as ArgsWithWhere, 'count') as Promise<Prisma.Result<TModel, TArgs, 'count'>>;
          },

          delete<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'delete'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'delete'>> {
            return patchHelper(this, args as ArgsWithWhere, 'delete') as Promise<Prisma.Result<TModel, TArgs, 'delete'>>;
          },

          deleteMany<TModel, TArgs>(
            this: TModel,
            args?: Prisma.Exact<TArgs, Prisma.Args<TModel, 'deleteMany'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'deleteMany'>> {
            return patchHelper(this, (args ?? {}) as ArgsWithWhere, 'deleteMany') as Promise<Prisma.Result<TModel, TArgs, 'deleteMany'>>;
          },

          findFirst<TModel, TArgs>(
            this: TModel,
            args?: Prisma.Exact<TArgs, Prisma.Args<TModel, 'findFirst'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'findFirst'>> {
            return patchHelper(this, (args ?? {}) as ArgsWithWhere, 'findFirst') as Promise<Prisma.Result<TModel, TArgs, 'findFirst'>>;
          },

          findFirstOrThrow<TModel, TArgs>(
            this: TModel,
            args?: Prisma.Exact<TArgs, Prisma.Args<TModel, 'findFirstOrThrow'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'findFirstOrThrow'>> {
            return patchHelper(this, (args ?? {}) as ArgsWithWhere, 'findFirstOrThrow') as Promise<Prisma.Result<TModel, TArgs, 'findFirstOrThrow'>>;
          },

          findMany<TModel, TArgs>(
            this: TModel,
            args?: Prisma.Exact<TArgs, Prisma.Args<TModel, 'findMany'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'findMany'>> {
            return patchHelper(this, (args ?? {}) as ArgsWithWhere, 'findMany') as Promise<Prisma.Result<TModel, TArgs, 'findMany'>>;
          },

          findUnique<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'findUnique'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'findUnique'>> {
            return patchHelper(this, args as ArgsWithWhere, 'findUnique') as Promise<Prisma.Result<TModel, TArgs, 'findUnique'>>;
          },

          findUniqueOrThrow<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'findUniqueOrThrow'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'findUniqueOrThrow'>> {
            return patchHelper(this, args as ArgsWithWhere, 'findUniqueOrThrow') as Promise<Prisma.Result<TModel, TArgs, 'findUniqueOrThrow'>>;
          },

          groupBy<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'groupBy'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'groupBy'>> {
            return patchHelper(this, args as ArgsWithWhere, 'groupBy') as Promise<Prisma.Result<TModel, TArgs, 'groupBy'>>;
          },

          update<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'update'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'update'>> {
            return patchHelper(this, args as ArgsWithWhere, 'update') as Promise<Prisma.Result<TModel, TArgs, 'update'>>;
          },

          updateMany<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'updateMany'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'updateMany'>> {
            return patchHelper(this, args as ArgsWithWhere, 'updateMany') as Promise<Prisma.Result<TModel, TArgs, 'updateMany'>>;
          },

          upsert<TModel, TArgs>(
            this: TModel,
            args: Prisma.Exact<TArgs, Prisma.Args<TModel, 'upsert'>> & { skipTenantCheck?: boolean; dangerIgnoreMultiTenant?: boolean; skipSecondaryTenantCheck?: boolean }
          ): Promise<Prisma.Result<TModel, TArgs, 'upsert'>> {
            return patchHelper(this, args as ArgsWithWhere, 'upsert') as Promise<Prisma.Result<TModel, TArgs, 'upsert'>>;
          },
        },
      },
    });
  });
}
