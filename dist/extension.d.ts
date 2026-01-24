import { Prisma } from '@prisma/client/extension';
import type { TenantExtensionConfig } from './types.js';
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
export declare function createTenantExtension<T extends object>(config: TenantExtensionConfig<T>): (client: any) => import("@prisma/client/extension").PrismaClientExtends<import("@prisma/client/runtime/client").InternalArgs<{}, {
    $allModels: {
        aggregate<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "aggregate">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "aggregate">>;
        count<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "count">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "count">>;
        delete<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "delete">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "delete">>;
        deleteMany<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "deleteMany">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "deleteMany">>;
        findFirst<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findFirst">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "findFirst">>;
        findFirstOrThrow<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findFirstOrThrow">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "findFirstOrThrow">>;
        findMany<TModel, TArgs>(this: TModel, args?: Prisma.Exact<TArgs, Prisma.Args<TModel, "findMany">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "findMany">>;
        findUnique<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "findUnique">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "findUnique">>;
        findUniqueOrThrow<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "findUniqueOrThrow">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "findUniqueOrThrow">>;
        groupBy<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "groupBy">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "groupBy">>;
        update<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "update">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "update">>;
        updateMany<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "updateMany">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "updateMany">>;
        upsert<TModel, TArgs>(this: TModel, args: Prisma.Exact<TArgs, Prisma.Args<TModel, "upsert">> & ArgsWithWhere): Promise<Prisma.Result<TModel, TArgs, "upsert">>;
    };
}, {}, {}> & import("@prisma/client/runtime/client").DefaultArgs>;
export {};
//# sourceMappingURL=extension.d.ts.map