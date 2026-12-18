import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';

import { getSystemMetrics } from '@/lib/stressEngine';
import { getPool } from '@/lib/db';

export async function GET() {
  const sys = getSystemMetrics();
  let db: any = { ok: false };
  try {
    const pool = getPool();
    const r = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM pg_stat_activity) AS total_connections,
        (SELECT count(*)::int FROM pg_stat_activity WHERE state = 'active') AS active_connections,
        (SELECT count(*)::int FROM pg_stat_activity WHERE wait_event_type = 'Lock') AS lock_waits
    `);
    db = { ok: true, ...r.rows[0] };
  } catch (e: any) {
    db = { ok: false, error: e?.message || String(e) };
  }
  return NextResponse.json({ ...sys, db });
}
