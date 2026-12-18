import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

function cpuWork(iterations: number) {
  let digest = 'seed';
  for (let i = 0; i < iterations; i++) {
    digest = createHash('sha256').update(digest + ':' + i).digest('hex');
  }
  return digest.slice(0, 12);
}

export async function GET(req: Request) {
  const started = Date.now();
  const url = new URL(req.url);
  const requested = Number(url.searchParams.get('work') || 800);
  const work = Math.max(100, Math.min(5000, Math.floor(Number.isFinite(requested) ? requested : 800)));

  // Trabajo real de CPU (acotado) para estresar el event loop/proceso Node del contenedor stress.
  const hash = cpuWork(work);

  // Consulta corta a PostgreSQL para incluir actividad real de BD sin convertir esto en Query Flood.
  const pool = getPool();
  const db = await pool.query(
    `SELECT COUNT(*)::int AS metricas, COALESCE(MAX(id), 0)::int AS max_id FROM metricas`
  );

  return NextResponse.json({
    ok: true,
    service: 'stress-target',
    work,
    hash,
    db: db.rows[0],
    ms: Date.now() - started,
    ts: new Date().toISOString(),
  });
}
