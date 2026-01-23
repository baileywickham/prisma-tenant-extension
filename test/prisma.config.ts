import { defineConfig } from 'prisma/config';
import path from 'node:path';

export default defineConfig({
  schema: path.join(import.meta.dirname, 'prisma/schema.prisma'),
  migrations: {
    path: path.join(import.meta.dirname, 'prisma/migrations'),
  },
  datasource: {
    url: `file:${path.join(import.meta.dirname, 'prisma/test.db')}`,
  },
});
