'use client';

import { useEffect, useMemo, useState } from 'react';

type MechKey = 'httpFlood' | 'queryFlood' | 'insertFlood' | 'lockContention';
type MechState = { running: boolean; startedAt: string | null; stoppedAt: string | null; config: Record<string, number>; stats: { executed: number; errors: number; lastMs: number; lastError: string | null } };

const META: Record<MechKey, { title: string; desc: string; fields: { key: string; label: string; min: number; max: number; step?: number }[] }> = {
  httpFlood: { title: 'HTTP Flood', desc: 'Peticiones HTTP concurrentes al endpoint local /api/stress/target de Next.js (CPU acotada + consulta corta a PG) para estresar el proceso Node del contenedor stress.', fields: [ {key:'concurrency',label:'Concurrencia',min:1,max:50}, {key:'durationSec',label:'Duración (s)',min:5,max:600}, {key:'intervalMs',label:'Intervalo (ms)',min:0,max:5000}, {key:'work',label:'Trabajo CPU por petición',min:100,max:5000} ] },
  queryFlood: { title: 'Query Flood', desc: 'SELECT con JOINs y agregaciones sobre tablas stress_* en PostgreSQL (satura CPU de postgres).', fields: [ {key:'concurrency',label:'Concurrencia',min:1,max:30}, {key:'durationSec',label:'Duración (s)',min:5,max:600}, {key:'intervalMs',label:'Intervalo (ms)',min:0,max:5000} ] },
  insertFlood: { title: 'Insert Flood (batch)', desc: 'Inserciones masivas en lotes para estresar escritura/WAL/I/O.', fields: [ {key:'batchSize',label:'Tamaño lote',min:10,max:5000}, {key:'durationSec',label:'Duración (s)',min:5,max:600}, {key:'intervalMs',label:'Intervalo (ms)',min:0,max:5000} ] },
  lockContention: { title: 'Lock Contention', desc: 'Transacciones concurrentes sobre la misma fila para generar bloqueos.', fields: [ {key:'workers',label:'Workers',min:2,max:20}, {key:'durationSec',label:'Duración (s)',min:5,max:600}, {key:'holdMs',label:'Hold lock (ms)',min:100,max:10000} ] },
};

export default function Page() {
  const [status, setStatus] = useState<Record<MechKey, MechState> | null>(null);
  const [metrics, setMetrics] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [configs, setConfigs] = useState<Record<MechKey, Record<string, number>>>({
    httpFlood: { concurrency: 4, durationSec: 60, intervalMs: 100, work: 800 },
    queryFlood: { concurrency: 3, durationSec: 60, intervalMs: 300 },
    insertFlood: { batchSize: 200, durationSec: 60, intervalMs: 500 },
    lockContention: { workers: 4, durationSec: 60, holdMs: 1500 },
  });

  async function refresh() {
    try {
      const [s, m] = await Promise.all([
        fetch('/api/stress/status', { cache: 'no-store' }).then(r => r.json()),
        fetch('/api/metrics', { cache: 'no-store' }).then(r => r.json()),
      ]);
      setStatus(s.mechanisms);
      setMetrics(m);
    } catch {}
  }

  useEffect(() => { refresh(); const t = setInterval(refresh, 2000); return () => clearInterval(t); }, []);

  async function start(mechanism: MechKey) {
    setBusy(mechanism + ':start');
    try {
      await fetch('/api/stress/start', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ mechanism, config: configs[mechanism] }) });
      await refresh();
    } finally { setBusy(null); }
  }
  async function stop(mechanism: MechKey) {
    setBusy(mechanism + ':stop');
    try {
      await fetch('/api/stress/stop', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ mechanism }) });
      await refresh();
    } finally { setBusy(null); }
  }
  async function stopAll() {
    setBusy('all');
    try { await fetch('/api/stress/stop', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ all: true }) }); await refresh(); }
    finally { setBusy(null); }
  }

  const totalExec = useMemo(() => status ? Object.values(status).reduce((a,b)=>a + (b.stats?.executed||0), 0) : 0, [status]);
  const totalErr = useMemo(() => status ? Object.values(status).reduce((a,b)=>a + (b.stats?.errors||0), 0) : 0, [status]);

  return (
    <>
      <header className="hero">
        <p className="eyebrow">MiniProyecto · Sistemas Operativos 2026-2</p>
        <h1>Servidor de Aplicaciones Bajo Estrés</h1>
        <p className="lead">Panel de control para iniciar/detener mecanismos de carga sobre el servidor web y PostgreSQL. Usa esta vista junto con <code>htop</code>, <code>docker stats</code>, <code>vmstat</code> e <code>iostat</code> para observar el impacto real en el SO.</p>
      </header>
      <main>
        <div className="stats">
          <div className="stat"><div className="k">CPU contenedor stress (aprox.)</div><div className="v">{metrics?.cpuPct ?? '—'}%</div></div>
          <div className="stat"><div className="k">RAM contenedor stress (aprox.)</div><div className="v">{metrics?.ramPct ?? '—'}%</div></div>
          <div className="stat"><div className="k">Conexiones PG (activas/total)</div><div className="v">{metrics?.db?.ok ? `${metrics.db.active_connections}/${metrics.db.total_connections}` : '—'}</div></div>
          <div className="stat"><div className="k">Locks en espera (PG)</div><div className="v">{metrics?.db?.ok ? metrics.db.lock_waits : '—'}</div></div>
        </div>
        <p className="muted" style={{marginTop:-6, marginBottom:12}}>Nota: estas métricas son del <b>contenedor stress</b> (no del host). Para el informe usa <code>htop</code>, <code>vmstat</code>, <code>iostat</code>, <code>docker stats</code> y <code>pg_stat_activity</code>.</p>

        <div className="row space" style={{marginBottom:12}}>
          <div className="muted">Operaciones ejecutadas: <b style={{color:'#e8eefc'}}>{totalExec}</b> · Errores: <b style={{color: totalErr? '#fca5a5':'#e8eefc'}}>{totalErr}</b></div>
          <button className="btn stop" onClick={stopAll} disabled={busy==='all'}>Detener todo</button>
        </div>

        <div className="grid">
          {(Object.keys(META) as MechKey[]).map((key) => {
            const meta = META[key];
            const st = status?.[key];
            const cfg = configs[key];
            return (
              <section className="card" key={key}>
                <div className="row space">
                  <h3>{meta.title}</h3>
                  <span className={`pill ${st?.running ? 'on' : ''}`}><span className="dot"></span>{st?.running ? 'Ejecutando' : 'Detenido'}</span>
                </div>
                <p className="muted">{meta.desc}</p>
                {meta.fields.map(f => (
                  <div key={f.key}>
                    <label>{f.label}</label>
                    <input type="number" min={f.min} max={f.max} value={cfg[f.key] ?? 0}
                      onChange={(e)=> setConfigs(prev => ({...prev, [key]: {...prev[key], [f.key]: Number(e.target.value)}}))} />
                  </div>
                ))}
                <div className="row" style={{marginTop:12}}>
                  <button className="btn" onClick={()=>start(key)} disabled={!!busy || st?.running}>Iniciar</button>
                  <button className="btn stop" onClick={()=>stop(key)} disabled={!!busy || !st?.running}>Detener</button>
                </div>
                <div className="muted" style={{marginTop:10}}>
                  Ejecutadas: <b style={{color:'#e8eefc'}}>{st?.stats.executed ?? 0}</b> · Errores: <b style={{color:'#e8eefc'}}>{st?.stats.errors ?? 0}</b> · Última latencia: {st?.stats.lastMs ?? 0} ms
                  {st?.stats.lastError ? <div style={{color:'#fca5a5', marginTop:4}}>Error: {st.stats.lastError}</div> : null}
                </div>
              </section>
            );
          })}
        </div>

        <section className="card" style={{marginTop:16}}>
          <h3>Estado de mecanismos</h3>
          <div style={{overflowX:'auto'}}>
            <table>
              <thead><tr><th>Mecanismo</th><th>Estado</th><th>Inicio</th><th>Fin</th><th>Ejecutadas</th><th>Errores</th></tr></thead>
              <tbody>
                {(Object.keys(META) as MechKey[]).map(k => (
                  <tr key={k}>
                    <td>{META[k].title}</td>
                    <td style={{color: status?.[k]?.running ? '#86efac' : '#9fb0d0'}}>{status?.[k]?.running ? 'running' : 'stopped'}</td>
                    <td>{status?.[k]?.startedAt ? new Date(status[k].startedAt as string).toLocaleTimeString() : '—'}</td>
                    <td>{status?.[k]?.stoppedAt ? new Date(status[k].stoppedAt as string).toLocaleTimeString() : '—'}</td>
                    <td>{status?.[k]?.stats.executed ?? 0}</td>
                    <td>{status?.[k]?.stats.errors ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <p className="footer-note">Sugerencia de práctica: activa HTTP Flood + Query Flood, luego ejecuta el notebook de entrenamiento IA y observa <code>htop</code>, <code>docker stats</code>, <code>vmstat 2</code> y <code>pg_stat_activity</code>.</p>
      </main>
    </>
  );
}
