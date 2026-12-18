import os from 'os';
import fs from 'fs';
import { getPool } from './db';

export type Mechanism = 'httpFlood' | 'queryFlood' | 'insertFlood' | 'lockContention';

type MechanismState = {
  running: boolean;
  startedAt: string | null;
  stoppedAt: string | null;
  config: Record<string, number>;
  stats: {
    executed: number;
    errors: number;
    lastMs: number;
    lastError: string | null;
  };
};

type GlobalState = {
  mechanisms: Record<Mechanism, MechanismState>;
};

const defaults: Record<Mechanism, Record<string, number>> = {
  // Defaults moderados para no tumbar el panel en un equipo de 16 GB.
  httpFlood: { concurrency: 4, durationSec: 60, intervalMs: 100, work: 800 },
  queryFlood: { concurrency: 3, durationSec: 60, intervalMs: 300 },
  insertFlood: { batchSize: 200, durationSec: 60, intervalMs: 500 },
  lockContention: { workers: 4, durationSec: 60, holdMs: 1500 },
};

function freshState(): GlobalState {
  return {
    mechanisms: {
      httpFlood: { running: false, startedAt: null, stoppedAt: null, config: { ...defaults.httpFlood }, stats: { executed: 0, errors: 0, lastMs: 0, lastError: null } },
      queryFlood: { running: false, startedAt: null, stoppedAt: null, config: { ...defaults.queryFlood }, stats: { executed: 0, errors: 0, lastMs: 0, lastError: null } },
      insertFlood: { running: false, startedAt: null, stoppedAt: null, config: { ...defaults.insertFlood }, stats: { executed: 0, errors: 0, lastMs: 0, lastError: null } },
      lockContention: { running: false, startedAt: null, stoppedAt: null, config: { ...defaults.lockContention }, stats: { executed: 0, errors: 0, lastMs: 0, lastError: null } },
    },
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __stressState: GlobalState | undefined;
  // eslint-disable-next-line no-var
  var __stressStopFlags: Partial<Record<Mechanism, boolean>> | undefined;
}

function getState(): GlobalState {
  if (!global.__stressState) global.__stressState = freshState();
  return global.__stressState;
}
function getStopFlags() {
  if (!global.__stressStopFlags) global.__stressStopFlags = {};
  return global.__stressStopFlags;
}

function nowIso() { return new Date().toISOString(); }

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function getStatus() {
  const s = getState();
  return {
    timestamp: nowIso(),
    mechanisms: s.mechanisms,
  };
}

async function ensureStressTable() {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stress_events (
      id BIGSERIAL PRIMARY KEY,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      mecanismo TEXT NOT NULL,
      detalle TEXT,
      valor NUMERIC(12,2)
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stress_lock_demo (
      id INT PRIMARY KEY,
      contador INT NOT NULL DEFAULT 0,
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`INSERT INTO stress_lock_demo (id, contador) VALUES (1, 0) ON CONFLICT (id) DO NOTHING;`);
}

async function ensureStressSchema() {
  // Esquema propio del mini-proyecto (no toca la tabla metricas).
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stress_customers (
      id SERIAL PRIMARY KEY,
      nombre TEXT NOT NULL,
      segmento TEXT NOT NULL,
      ciudad TEXT NOT NULL,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS stress_orders (
      id SERIAL PRIMARY KEY,
      customer_id INT NOT NULL REFERENCES stress_customers(id),
      estado TEXT NOT NULL,
      total NUMERIC(12,2) NOT NULL,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS stress_order_items (
      id SERIAL PRIMARY KEY,
      order_id INT NOT NULL REFERENCES stress_orders(id),
      producto TEXT NOT NULL,
      cantidad INT NOT NULL,
      precio NUMERIC(12,2) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stress_orders_customer ON stress_orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_stress_orders_creado_en ON stress_orders(creado_en);
    CREATE INDEX IF NOT EXISTS idx_stress_items_order ON stress_order_items(order_id);
  `);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM stress_customers');
  if ((rows[0]?.n || 0) < 500) {
    await pool.query(`
      INSERT INTO stress_customers (nombre, segmento, ciudad, creado_en)
      SELECT
        'Cliente ' || g,
        (ARRAY['retail','pyme','corporativo','gobierno'])[1 + (g % 4)],
        (ARRAY['Cali','Tulua','Palmira','Bogota','Medellin'])[1 + (g % 5)],
        NOW() - ((g % 365) || ' days')::interval
      FROM generate_series(1, 500) AS g;
    `);
  }

  const orders = await pool.query('SELECT COUNT(*)::int AS n FROM stress_orders');
  if ((orders.rows[0]?.n || 0) < 3000) {
    await pool.query(`
      INSERT INTO stress_orders (customer_id, estado, total, creado_en)
      SELECT
        1 + (g % 500),
        (ARRAY['pendiente','pagado','enviado','cancelado'])[1 + (g % 4)],
        round((10 + random() * 990)::numeric, 2),
        NOW() - ((g % 365) || ' days')::interval
      FROM generate_series(1, 3000) AS g;
    `);
  }

  const items = await pool.query('SELECT COUNT(*)::int AS n FROM stress_order_items');
  if ((items.rows[0]?.n || 0) < 9000) {
    await pool.query(`
      INSERT INTO stress_order_items (order_id, producto, cantidad, precio)
      SELECT
        1 + (g % 3000),
        'Producto ' || (1 + (g % 50)),
        1 + (g % 10),
        round((5 + random() * 200)::numeric, 2)
      FROM generate_series(1, 9000) AS g;
    `);
  }
}

function withinDuration(startMs: number, durationSec: number, mechanism: Mechanism) {
  if (getStopFlags()[mechanism]) return false;
  return Date.now() - startMs < durationSec * 1000;
}

function sleepInterruptible(ms: number, mechanism: Mechanism) {
  return new Promise<void>((resolve) => {
    const end = Date.now() + ms;
    const tick = () => {
      if (getStopFlags()[mechanism] || Date.now() >= end) return resolve();
      setTimeout(tick, Math.min(100, end - Date.now()));
    };
    tick();
  });
}

async function runHttpFlood(config: Record<string, number>, mechanism: Mechanism) {
  const st = getState().mechanisms[mechanism];
  const concurrency = clamp(Math.floor(config.concurrency || 4), 1, 50);
  const durationSec = clamp(Math.floor(config.durationSec || 60), 5, 600);
  const intervalMs = clamp(Math.floor(config.intervalMs || 100), 0, 5000);
  const work = clamp(Math.floor(config.work || 800), 100, 5000);
  const start = Date.now();
  const port = process.env.PORT || '3001';
  // Por defecto golpea el endpoint local de ESTA app (Next.js/Node) para estresar el event loop.
  const target = process.env.STRESS_TARGET_URL || `http://127.0.0.1:${port}/api/stress/target`;
  const workers = Array.from({ length: concurrency }).map(async () => {
    while (withinDuration(start, durationSec, mechanism)) {
      const t0 = Date.now();
      try {
        const url = new URL(target);
        url.searchParams.set('work', String(work));
        const res = await fetch(url, { cache: 'no-store' });
        await res.text();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        st.stats.executed++;
        st.stats.lastMs = Date.now() - t0;
      } catch (e: any) {
        st.stats.errors++;
        st.stats.lastError = e?.message || String(e);
      }
      if (intervalMs > 0) await sleepInterruptible(intervalMs, mechanism);
    }
  });
  await Promise.allSettled(workers);
}

async function runQueryFlood(config: Record<string, number>, mechanism: Mechanism) {
  const st = getState().mechanisms[mechanism];
  const concurrency = clamp(Math.floor(config.concurrency || 3), 1, 30);
  const durationSec = clamp(Math.floor(config.durationSec || 60), 5, 600);
  const intervalMs = clamp(Math.floor(config.intervalMs || 300), 0, 5000);
  const start = Date.now();
  await ensureStressTable();
  await ensureStressSchema();
  const pool = getPool();
  const segments = ['retail', 'pyme', 'corporativo', 'gobierno'];
  const workers = Array.from({ length: concurrency }).map(async (_, workerIdx) => {
    let i = 0;
    while (withinDuration(start, durationSec, mechanism)) {
      const t0 = Date.now();
      const segment = segments[(workerIdx + i) % segments.length];
      const minTotal = 50 + (i % 5) * 50;
      try {
        // Consulta acotada con JOIN real sobre tablas propias + agregaciones.
        await pool.query(
          `
          SELECT
            c.id AS customer_id,
            c.segmento,
            COUNT(DISTINCT o.id) AS ordenes,
            SUM(oi.cantidad * oi.precio)::numeric(12,2) AS total_vendido,
            AVG(oi.precio)::numeric(12,2) AS precio_promedio,
            MAX(o.creado_en) AS ultima_orden
          FROM stress_customers c
          JOIN stress_orders o ON o.customer_id = c.id
          JOIN stress_order_items oi ON oi.order_id = o.id
          WHERE c.segmento = $1
            AND o.estado IN ('pagado', 'enviado', 'pendiente')
            AND o.total >= $2
          GROUP BY c.id, c.segmento
          HAVING SUM(oi.cantidad * oi.precio) > $3
          ORDER BY total_vendido DESC
          LIMIT 20;
          `,
          [segment, minTotal, minTotal * 2]
        );
        st.stats.executed++;
        st.stats.lastMs = Date.now() - t0;
      } catch (e: any) {
        st.stats.errors++;
        st.stats.lastError = e?.message || String(e);
      }
      i++;
      if (intervalMs > 0) await sleepInterruptible(intervalMs, mechanism);
    }
  });
  await Promise.allSettled(workers);
}

async function runInsertFlood(config: Record<string, number>, mechanism: Mechanism) {
  const st = getState().mechanisms[mechanism];
  const batchSize = clamp(Math.floor(config.batchSize || 200), 10, 5000);
  const durationSec = clamp(Math.floor(config.durationSec || 60), 5, 600);
  const intervalMs = clamp(Math.floor(config.intervalMs || 500), 0, 5000);
  const start = Date.now();
  await ensureStressTable();
  const pool = getPool();
  while (withinDuration(start, durationSec, mechanism)) {
    const t0 = Date.now();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const values: string[] = [];
      const params: any[] = [];
      for (let i = 0; i < batchSize; i++) {
        params.push('insertFlood', `batch-${Date.now()}-${i}`, Math.random() * 100);
        const base = i * 3;
        values.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
      }
      await client.query(
        `INSERT INTO stress_events (mecanismo, detalle, valor) VALUES ${values.join(',')}`,
        params
      );
      await client.query('COMMIT');
      st.stats.executed += batchSize;
      st.stats.lastMs = Date.now() - t0;
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      st.stats.errors++;
      st.stats.lastError = e?.message || String(e);
    } finally {
      client.release();
    }
    if (intervalMs > 0) await sleepInterruptible(intervalMs, mechanism);
  }
}

async function runLockContention(config: Record<string, number>, mechanism: Mechanism) {
  const st = getState().mechanisms[mechanism];
  const workers = clamp(Math.floor(config.workers || 4), 2, 20);
  const durationSec = clamp(Math.floor(config.durationSec || 60), 5, 600);
  const holdMs = clamp(Math.floor(config.holdMs || 1500), 100, 10000);
  const start = Date.now();
  await ensureStressTable();
  const pool = getPool();
  const jobs = Array.from({ length: workers }).map(async () => {
    while (withinDuration(start, durationSec, mechanism)) {
      const t0 = Date.now();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Bloquea la misma fila para generar contención/lock waits.
        await client.query('SELECT contador FROM stress_lock_demo WHERE id = 1 FOR UPDATE');
        await client.query('UPDATE stress_lock_demo SET contador = contador + 1, actualizado_en = NOW() WHERE id = 1');
        await sleepInterruptible(holdMs, mechanism);
        if (getStopFlags()[mechanism]) {
          await client.query('ROLLBACK');
        } else {
          await client.query('COMMIT');
          st.stats.executed++;
          st.stats.lastMs = Date.now() - t0;
        }
      } catch (e: any) {
        await client.query('ROLLBACK').catch(() => {});
        st.stats.errors++;
        st.stats.lastError = e?.message || String(e);
      } finally {
        client.release();
      }
    }
  });
  await Promise.allSettled(jobs);
}

export async function startMechanism(mechanism: Mechanism, config?: Record<string, number>) {
  const state = getState();
  const st = state.mechanisms[mechanism];
  if (st.running) return { ok: true, message: 'Ya estaba en ejecución', status: getStatus() };
  st.config = { ...defaults[mechanism], ...(config || {}) };
  st.running = true;
  st.startedAt = nowIso();
  st.stoppedAt = null;
  st.stats.lastError = null;
  getStopFlags()[mechanism] = false;

  const runner = async () => {
    try {
      if (mechanism === 'httpFlood') await runHttpFlood(st.config, mechanism);
      if (mechanism === 'queryFlood') await runQueryFlood(st.config, mechanism);
      if (mechanism === 'insertFlood') await runInsertFlood(st.config, mechanism);
      if (mechanism === 'lockContention') await runLockContention(st.config, mechanism);
    } finally {
      st.running = false;
      st.stoppedAt = nowIso();
      getStopFlags()[mechanism] = false;
    }
  };
  // fire and forget
  void runner();
  return { ok: true, message: 'Mecanismo iniciado', status: getStatus() };
}

export function stopMechanism(mechanism: Mechanism) {
  const st = getState().mechanisms[mechanism];
  getStopFlags()[mechanism] = true;
  // no marcamos executed aquí; la corrida en curso terminará y hará cleanup.
  return { ok: true, message: 'Señal de detención enviada', status: getStatus() };
}

export function stopAll() {
  (Object.keys(getState().mechanisms) as Mechanism[]).forEach(stopMechanism);
  return { ok: true, message: 'Todos detenidos', status: getStatus() };
}

// Métricas del proceso/contenedor de estrés (no del host completo).
let cpuPrev: { idle: number; total: number } | null = null;
function readCpu() {
  try {
    const line = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0];
    const parts = line.trim().split(/\s+/).slice(1).map(Number);
    const idle = parts[3] + (parts[4] || 0);
    const total = parts.reduce((a, b) => a + b, 0);
    return { idle, total };
  } catch { return null; }
}
// Primera muestra para evitar CPU=0 permanente en el primer render.
cpuPrev = readCpu();
export function getSystemMetrics() {
  const cur = readCpu();
  let cpuPct = 0;
  if (cur && cpuPrev) {
    const td = cur.total - cpuPrev.total;
    const id = cur.idle - cpuPrev.idle;
    cpuPct = td > 0 ? Math.max(0, Math.min(100, (1 - id / td) * 100)) : 0;
  }
  if (cur) cpuPrev = cur;
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  return {
    timestamp: nowIso(),
    cpuPct: Number(cpuPct.toFixed(1)),
    ramPct: total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0,
    ramUsed: used,
    ramTotal: total,
    loadavg: os.loadavg(),
    cores: os.cpus().length,
    hostname: os.hostname(),
  };
}
