/**
 * Cache for detected model sets to avoid repeated introspection
 */
const modelCache = new Map();
/**
 * Gets the DMMF datamodel from a Prisma client instance.
 * Supports both Prisma v7+ runtime data model access patterns.
 */
export function getDMMFDatamodel(client) {
    const prismaClient = client;
    // Prisma v7+ uses _runtimeDataModel
    if (prismaClient._runtimeDataModel) {
        return prismaClient._runtimeDataModel;
    }
    // Fallback to _baseDmmf for some versions
    if (prismaClient._baseDmmf?.datamodel) {
        return prismaClient._baseDmmf.datamodel;
    }
    return null;
}
/**
 * Detects which models have a specific field by introspecting the Prisma DMMF.
 *
 * @param client - The Prisma client instance
 * @param fieldName - The field name to search for (e.g., 'organizationId')
 * @returns A Set of model names that have the specified field
 */
export function detectModelsWithField(client, fieldName) {
    const cacheKey = `${fieldName}`;
    const cached = modelCache.get(cacheKey);
    if (cached) {
        return cached;
    }
    const datamodel = getDMMFDatamodel(client);
    if (!datamodel) {
        console.warn('prisma-tenant-extension: Unable to access Prisma DMMF. ' +
            'Please provide explicit modelsWithTenant configuration.');
        return new Set();
    }
    const modelsWithField = new Set();
    // Handle both array (older Prisma) and object (Prisma 7+) formats
    const modelsIterable = Array.isArray(datamodel.models)
        ? datamodel.models
        : Object.entries(datamodel.models).map(([name, model]) => ({ name, fields: model.fields }));
    for (const model of modelsIterable) {
        const hasField = model.fields.some((field) => field.name === fieldName);
        if (hasField) {
            modelsWithField.add(model.name);
        }
    }
    modelCache.set(cacheKey, modelsWithField);
    return modelsWithField;
}
/**
 * Clears the model detection cache. Useful for testing or when schema changes.
 */
export function clearModelCache() {
    modelCache.clear();
}
//# sourceMappingURL=introspection.js.map