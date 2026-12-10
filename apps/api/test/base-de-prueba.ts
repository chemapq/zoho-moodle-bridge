import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '../src/generated/prisma/client.js';

/** Postgres en memoria con las migraciones aplicadas: cada test empieza de cero. */
export async function baseDePrueba() {
  const pg = new PGlite();
  const dir = join(import.meta.dirname, '../prisma/migrations');
  for (const m of readdirSync(dir).filter((d) => !d.endsWith('.toml')).sort())
    await pg.exec(readFileSync(join(dir, m, 'migration.sql'), 'utf8'));
  return new PrismaClient({ adapter: new PrismaPGlite(pg) });
}
