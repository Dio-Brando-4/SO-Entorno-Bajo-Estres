/* Dashboard de monitoreo - consume la API de Node.js a través de Nginx */
'use strict';

const byId = (id) => document.getElementById(id);
const numberFmt = new Intl.NumberFormat('es-CO');

function setText(id, value) {
  const el = byId(id);
  if (el) el.textContent = value;
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  let size = value;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const decimals = size >= 10 || index === 0 ? 0 : 1;
  return `${size.toFixed(decimals)} ${units[index]}`;
}

function formatUptime(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? `${days}d` : '', `${hours}h`, `${minutes}m`].filter(Boolean).join(' ');
}

function setBar(id, percent) {
  const bar = byId(id);
  if (!bar) return;
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  bar.style.width = `${value}%`;
  bar.classList.toggle('is-warn', value >= 65 && value < 85);
  bar.classList.toggle('is-danger', value >= 85);
}

function setOnline(online, detail = '') {
  const status = byId('global-status');
  const text = byId('global-status-text');
  if (!status || !text) return;
  status.classList.toggle('is-online', online);
  status.classList.toggle('is-offline', !online);
  text.textContent = online ? 'API conectada' : `Sin conexión${detail ? `: ${detail}` : ''}`;
}

async function getJSON(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadSystem() {
  try {
    const data = await getJSON('/api/system');
    const { cpu, memory, disk, loadavg } = data;

    setText('cpu-value', `${cpu.percent.toFixed(1)}%`);
    setBar('cpu-bar', cpu.percent);
    setText('cpu-detail', `${cpu.cores} núcleos · ${cpu.model}`);

    setText('mem-value', `${memory.percent.toFixed(1)}%`);
    setBar('mem-bar', memory.percent);
    setText('mem-detail', `${formatBytes(memory.used)} de ${formatBytes(memory.total)} · ${formatBytes(memory.free)} libres`);

    if (disk) {
      setText('disk-value', `${disk.percent.toFixed(1)}%`);
      setBar('disk-bar', disk.percent);
      setText('disk-detail', `${formatBytes(disk.used)} de ${formatBytes(disk.total)} · ${formatBytes(disk.free)} libres`);
    } else {
      setText('disk-value', 'N/D');
      setText('disk-detail', 'No fue posible leer el uso del disco.');
    }

    setText('load-value', loadavg[0].toFixed(2));
    setText('load-detail', `1 min: ${loadavg[0].toFixed(2)} · 5 min: ${loadavg[1].toFixed(2)} · 15 min: ${loadavg[2].toFixed(2)}`);

    setText('uptime-value', formatUptime(data.uptimeSeconds));
    setText('uptime-detail', `Equipo encendido hace ${formatUptime(data.uptimeSeconds)}`);

    setText('container-value', data.container.id.slice(0, 12));
    setText('container-detail', `PID ${data.container.pid} · ${data.hostname}`);

    setText('info-hostname', data.hostname);
    setText('info-platform', `${data.platform} ${data.release}`);
    setText('info-arch', data.arch);
    setText('info-release', data.release);
    setText('info-node', data.node);
    setText('info-cpu', `${cpu.cores} núcleos · ${cpu.model}`);

    setText('last-update', new Date(data.timestamp).toLocaleTimeString('es-CO'));
    setOnline(true);
  } catch (error) {
    setOnline(false, error.message);
  }
}

async function loadDb() {
  const pill = byId('db-status');
  try {
    const data = await getJSON('/api/db/status');
    if (pill) {
      pill.textContent = 'Conectada';
      pill.classList.add('is-ok');
      pill.classList.remove('is-bad');
    }
    setText('db-version', String(data.version).split(',')[0]);
    setText('db-now', new Date(data.now).toLocaleString('es-CO'));
  } catch (error) {
    if (pill) {
      pill.textContent = 'Sin conexión';
      pill.classList.add('is-bad');
      pill.classList.remove('is-ok');
    }
    setText('db-version', '—');
    setText('db-now', '—');
  }
}

async function loadMetrics() {
  const body = byId('metrics-body');
  if (!body) return;
  try {
    const data = await getJSON('/api/metrics?limit=12');
    if (!data.metrics || data.metrics.length === 0) {
      body.innerHTML = '<tr><td colspan="7" class="empty">Sin datos todavía.</td></tr>';
      return;
    }
    body.replaceChildren(...data.metrics.map((row) => {
      const tr = document.createElement('tr');
      const values = [
        row.id,
        new Date(row.creado_en).toLocaleString('es-CO'),
        `${Number(row.cpu_pct).toFixed(1)}%`,
        `${Number(row.memoria_pct).toFixed(1)}%`,
        row.disco_pct === null ? '—' : `${Number(row.disco_pct).toFixed(1)}%`,
        row.carga_1m === null ? '—' : Number(row.carga_1m).toFixed(2),
        row.host || '—',
      ];
      for (const value of values) {
        const td = document.createElement('td');
        td.textContent = String(value);
        tr.appendChild(td);
      }
      return tr;
    }));
  } catch (error) {
    body.innerHTML = '<tr><td colspan="7" class="empty">No fue posible cargar las muestras.</td></tr>';
  }
}

function setFeedback(message, type = '') {
  const el = byId('db-feedback');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('is-ok', 'is-error');
  if (type) el.classList.add(type);
}

async function saveSnapshot(silent = false) {
  const button = byId('btn-snapshot');
  if (!silent && button) {
    button.disabled = true;
    button.textContent = 'Guardando…';
    setFeedback('');
  }
  try {
    const data = await getJSON('/api/metrics', { method: 'POST' });
    if (!silent) setFeedback(`Muestra #${data.id} guardada correctamente.`, 'is-ok');
    await loadMetrics();
  } catch (error) {
    if (!silent) setFeedback(`No se pudo guardar: ${error.message}`, 'is-error');
  } finally {
    if (!silent && button) {
      button.disabled = false;
      button.textContent = 'Guardar muestra ahora';
    }
  }
}

function configureLinks() {
  const config = window.ENTORNO_CONFIG || {};
  const host = location.hostname || 'localhost';
  const base = `${location.protocol}//${host}`;
  const pgadminPort = config.pgadminPort || '5050';
  const jupyterPort = config.jupyterPort || '8888';
  const pgadmin = byId('link-pgadmin');
  const jupyter = byId('link-jupyter');
  if (pgadmin) pgadmin.href = `${base}:${pgadminPort}`;
  if (jupyter) jupyter.href = `${base}:${jupyterPort}`;
}

function init() {
  configureLinks();

  const button = byId('btn-snapshot');
  if (button) button.addEventListener('click', () => saveSnapshot(false));

  loadSystem();
  loadDb();
  loadMetrics();

  setInterval(loadSystem, 3000);
  setInterval(loadDb, 15000);
  setInterval(loadMetrics, 10000);
  setInterval(() => saveSnapshot(true), 30000);
  setTimeout(() => saveSnapshot(true), 5000);
}

document.addEventListener('DOMContentLoaded', init);
