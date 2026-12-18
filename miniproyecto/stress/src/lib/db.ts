import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __stressPool: Pool | undefined;
}

export function getPool() {
  if (!global.__stressPool) {
    global.__stressPool = new Pool({
      host: process.env.PG_HOST || 'db',
      port: Number(process.env.PG_PORT || 5432),
      user: process.env.PG_USER || 'monitor',
      password: process.env.PG_PASSWORD || 'monitor',
      database: process.env.PG_DATABASE || 'monitoreo',
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }
  return global.__stressPool;
}
