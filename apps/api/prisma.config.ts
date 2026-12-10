import { defineConfig } from 'prisma/config';

// Sin dependencias: Node carga .env si existe (en el servidor las variables vienen del entorno).
try {
  process.loadEnvFile('.env');
} catch {
  /* sin .env */
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL, shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL },
});
