import type { DMMFDatamodel } from './types.js';
/**
 * Gets the DMMF datamodel from a Prisma client instance.
 * Supports both Prisma v7+ runtime data model access patterns.
 */
export declare function getDMMFDatamodel(client: unknown): DMMFDatamodel | null;
/**
 * Detects which models have a specific field by introspecting the Prisma DMMF.
 *
 * @param client - The Prisma client instance
 * @param fieldName - The field name to search for (e.g., 'organizationId')
 * @returns A Set of model names that have the specified field
 */
export declare function detectModelsWithField(client: unknown, fieldName: string): Set<string>;
/**
 * Clears the model detection cache. Useful for testing or when schema changes.
 */
export declare function clearModelCache(): void;
//# sourceMappingURL=introspection.d.ts.map