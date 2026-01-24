import { Prisma } from '@prisma/client/extension';
import type { TenantExtensionConfig } from './types.js';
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
export declare function createTenantExtension<T extends object>(config: TenantExtensionConfig<T>): (client: any) => import("@prisma/client/extension").PrismaClientExtends<import("@prisma/client/runtime/client").InternalArgs<{}, {
    $allModels: {
        aggregate<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "aggregate">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "aggregate">>;
        count<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "count">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "count">>;
        delete<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "delete">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "delete">>;
        deleteMany<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "deleteMany">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "deleteMany">>;
        findFirst<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findFirst">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "findFirst">>;
        findFirstOrThrow<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findFirstOrThrow">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "findFirstOrThrow">>;
        findMany<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findMany">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "findMany">>;
        findUnique<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "findUnique">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "findUnique">>;
        findUniqueOrThrow<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "findUniqueOrThrow">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "findUniqueOrThrow">>;
        groupBy<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "groupBy">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "groupBy">>;
        update<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "update">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "update">>;
        updateMany<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "updateMany">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "updateMany">>;
        upsert<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "upsert">> & {
            skipTenantCheck?: boolean;
            dangerIgnoreMultiTenant?: boolean;
            skipSecondaryTenantCheck?: boolean;
        }): Promise<Prisma.Result<TModel, TArgs, "upsert">>;
    };
}, {}, {}> & import("@prisma/client/runtime/client").DefaultArgs>;
//# sourceMappingURL=extension.d.ts.map