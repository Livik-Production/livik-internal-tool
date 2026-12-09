// lib/prisma.ts
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const globalForPrisma = globalThis as unknown as {
  __prisma?: PrismaClient;
};

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]'];

// Local Postgres usually has no SSL, so skip it for local hosts or when the
// URL says sslmode=disable. Remote databases (e.g. Neon) keep SSL as before.
function getSslConfig(
  connectionString: string
): false | { rejectUnauthorized: boolean } {
  try {
    const url = new URL(connectionString);
    if (
      LOCAL_HOSTS.includes(url.hostname) ||
      url.searchParams.get('sslmode') === 'disable'
    ) {
      return false;
    }
  } catch {
    // Unparseable URL: fall through to the previous default.
  }
  return { rejectUnauthorized: false };
}

if (!globalForPrisma.__prisma) {
  // sanitize DATABASE_URL (remove surrounding single/double quotes if present)
  const rawUrl = process.env.DATABASE_URL || '';
  const connectionString = rawUrl.replace(/^['"]|['"]$/g, '');

  // Use a pg.Pool instead of a single Client. Pools handle TLS and connection
  const pool = new pg.Pool({
    connectionString,
    ssl: getSslConfig(connectionString),
    // sensible defaults
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
  });

  globalForPrisma.__prisma = new PrismaClient({
    adapter: new PrismaPg(pool),
    log: ['query', 'info', 'warn', 'error'],
  });
}

export const prisma = globalForPrisma.__prisma;
