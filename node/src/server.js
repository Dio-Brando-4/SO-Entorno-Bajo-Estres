'use strict';

const express = require('express');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const { Pool } = require('pg');

const PORT = Number(process.env.PORT || 3000);

const pool = new Pool({
  host: process.env.PG_HOST || 'db',
  port: Number(process.env.PG_PORT || 5432),
  user: process.env.PG_USER || 'monitor',
  password: process.env.PG_PASSWORD || 'monitor',
  database: process.env.PG_DATABASE || 'monitoreo',
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

/* ------------------------------------------------------------------ */
/* Muestreo de CPU leyendo /proc/stat                                  */
/* ------------------------------------------------------------------ */

let cpuPercent = 0;
let previousCpu = null;

function readCpuTimes() {
  try {
    const firstLine = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0];
    const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
    if (parts.length < 4 || parts.some(Number.isNaN)) return null;
    const idle = parts[3] + (parts[4] || 0);
    const total = parts.reduce((sum, value) => sum + value, 0);
    return { idle, total };
  } catch (error) {
    return null;
  }
}

function sampleCpu() {
  const current = readCpuTimes();
  if (!current) return;
  if (previousCpu) {
    const totalDelta = current.total - previousCpu.total;
    const idleDelta = current.idle - previousCpu.idle;
    if (totalDelta > 0) {
      const usage = (1 - idleDelta / totalDelta) * 100;
      cpuPercent = Math.max(0, Math.min(100, usage));
    }
  }
  previousCpu = current;
}

sampleCpu();
setInterval(sampleCpu, 2000);

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

async function getDiskInfo() {
  try {
    const stats = await fsp.statfs('/');
    const total = stats.blocks * stats.bsize;
    const free = stats.bavail * stats.bsize;
    const used = total - free;
    return {
      total,
      used,
      free,
      percent: total > 0 ? (used / total) * 100 : 0,
    };
  } catch (error) {
    return null;
  }
}

async function buildSnapshot() {
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  const usedMemory = totalMemory - freeMemory;
  const cpus = os.cpus();
  const disk = await getDiskInfo();
  const loadavg = os.loadavg();

  return {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    node: process.version,
    uptimeSeconds: Math.round(os.uptime()),
    loadavg: loadavg.map((value) => Number(value.toFixed(2))),
    cpu: {
      cores: cpus.length,
      model: cpus[0] && cpus[0].model ? cpus[0].model.trim() : 'N/D',
      percent: Number(cpuPercent.toFixed(1)),
    },
    memory: {
      total: totalMemory,
      used: usedMemory,
      free: freeMemory,
      percent: totalMemory > 0 ? Number(((usedMemory / totalMemory) * 100).toFixed(1)) : 0,
    },
    disk: disk
      ? {
          total: disk.total,
          used: disk.used,
          free: disk.free,
          percent: Number(disk.percent.toFixed(1)),
        }
      : null,
    container: {
      id: os.hostname(),
      pid: process.pid,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Rutas de la API                                                     */
/* ------------------------------------------------------------------ */

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'monitor-entorno',
    uptime: Number(process.uptime().toFixed(1)),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/system', async (req, res, next) => {
  try {
    res.json(await buildSnapshot());
  } catch (error) {
    next(error);
  }
});

app.get('/api/db/status', async (req, res) => {
  try {
    const result = await pool.query('SELECT version() AS version, now() AS now');
    res.json({
      status: 'ok',
      version: result.rows[0].version,
      now: result.rows[0].now,
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      message: 'No fue posible conectar con PostgreSQL',
      detail: error.message,
    });
  }
});

app.get('/api/metrics', async (req, res, next) => {
  try {
    const requested = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 100) : 12;
    const result = await pool.query(
      `SELECT id, creado_en, cpu_pct, memoria_pct, disco_pct, carga_1m, host
         FROM metricas
        ORDER BY id DESC
        LIMIT $1`,
      [limit]
    );
    res.json({ count: result.rowCount, metrics: result.rows });
  } catch (error) {
    next(error);
  }
});

app.post('/api/metrics', async (req, res, next) => {
  try {
    const snapshot = await buildSnapshot();
    const result = await pool.query(
      `INSERT INTO metricas (cpu_pct, memoria_pct, disco_pct, carga_1m, host)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, creado_en`,
      [
        snapshot.cpu.percent,
        snapshot.memory.percent,
        snapshot.disk ? snapshot.disk.percent : null,
        snapshot.loadavg[0],
        snapshot.hostname,
      ]
    );
    res.status(201).json({
      id: result.rows[0].id,
      creado_en: result.rows[0].creado_en,
      guardado: true,
    });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ status: 'error', message: 'Ruta no encontrada' });
});

app.use((error, req, res, next) => {
  console.error('[error]', error.message);
  res.status(500).json({
    status: 'error',
    message: 'Error interno del servidor',
    detail: process.env.NODE_ENV === 'production' ? undefined : error.message,
  });
});

/* ------------------------------------------------------------------ */
/* Arranque y cierre ordenado                                          */
/* ------------------------------------------------------------------ */

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[monitor] API escuchando en http://0.0.0.0:${PORT}`);
});

async function shutdown(signal) {
  console.log(`[monitor] Recibido ${signal}, cerrando…`);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
