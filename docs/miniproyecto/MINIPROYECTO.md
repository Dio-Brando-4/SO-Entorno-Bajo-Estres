# MiniProyecto - Servidor de Aplicaciones Bajo Estrés

Base tomada de `Proyecto Final/entorno-contenedores` y extendida para el mini-proyecto de Sistemas Operativos. **No se eliminan ni reemplazan** los servicios previos (`db`, `app`, `web`, `pgadmin`, `jupyter`); solo se agrega/ajusta lo necesario para el estrés.

## Qué incluye

- Servicio **`stress`** (Next.js 14 + App Router + TypeScript) en `docker-compose.yml`.
- Panel web: `http://localhost:3001` para iniciar/detener mecanismos y configurar parámetros.
- Endpoint objetivo real de estrés HTTP: `GET /api/stress/target` (dentro de la app `stress`) que hace trabajo de CPU acotado + una consulta corta a PostgreSQL.
- Mecanismos:
  - **HTTP Flood**: peticiones concurrentes al endpoint local `/api/stress/target` del contenedor `stress` (satura proceso Node/event loop).
  - **Query Flood**: `SELECT` con `JOIN` + agregaciones sobre tablas `stress_*` en PostgreSQL.
  - **Insert Flood**: `INSERT` por lotes en `stress_events`.
  - **Lock Contention**: transacciones concurrentes con `SELECT ... FOR UPDATE` sobre la misma fila (`stress_lock_demo`).

## Servicios

| Servicio | Puerto | Rol |
|---|---:|---|
| web (Nginx) | 8080 | Dashboard base + proxy /api |
| app (Node/Express) | interno 3000 | API de monitoreo base |
| stress (Next.js) | 3001 | **Panel + API de estrés (mini-proyecto)** |
| db (PostgreSQL) | interno 5432 | Base de datos |
| pgadmin | 5050 | Admin PostgreSQL (versión fijada) |
| jupyter | 8888 | Notebooks (incluye PyTorch CPU) |

## Levantar

```bash
cp .env.example .env   # si no existe
docker compose up -d --build
docker compose ps
```

URLs:
- Panel estrés: http://localhost:3001
- Dashboard base: http://localhost:8080
- pgAdmin: http://localhost:5050
- Jupyter: http://localhost:8888

## Cómo usar cada mecanismo (y qué observar)

> **Importante:** las métricas del panel son del **contenedor stress** (control/observación rápida). Las métricas válidas para el análisis/informe son: `htop`, `vmstat`, `iostat`, `docker stats` y `pg_stat_activity`/`pg_locks`.

### 1) HTTP Flood (estresar Next.js/Node)
- **Acción:** iniciar HTTP Flood en el panel (concurrencia/duración/intervalo/trabajo CPU).
- **Qué hace:** muchas peticiones HTTP concurrentes a `/api/stress/target` (cálculo CPU + consulta corta a PG).
- **Recurso estresado:** CPU del proceso Node.js del contenedor `entorno_stress` (event loop/workers).
- **Observar:** `docker stats`, `htop` (proceso `node`/`next-server` dentro de `entorno_stress`).
- **Cadena causal:** más requests concurrentes -> más ejecución JS + hash CPU en Node -> sube `%CPU` de `entorno_stress`/proceso `node`; pueden subir latencias/errores si la concurrencia es alta.

### 2) Query Flood (estresar PostgreSQL por CPU)
- **Acción:** iniciar Query Flood.
- **Qué hace:** `SELECT` con `JOIN` entre `stress_customers`, `stress_orders`, `stress_order_items` + `COUNT/SUM/AVG` + `GROUP BY/ORDER BY/LIMIT` (consultas parametrizadas).
- **Recurso estresado:** CPU de PostgreSQL.
- **Observar:** `docker stats`, `htop` (`postgres`), `pg_stat_activity`.
- **Cadena causal:** consultas pesadas paralelas -> PostgreSQL planifica/ejecuta JOIN+agregaciones -> sube CPU de `entorno_db` y aparecen consultas `active` en `pg_stat_activity`.

### 3) Insert Flood (estresar escritura/I/O)
- **Acción:** iniciar Insert Flood (batchSize/duración/intervalo).
- **Qué hace:** inserciones por lote en `stress_events`.
- **Recurso estresado:** I/O de disco / WAL / escritura de PostgreSQL.
- **Observar:** `docker stats`, `vmstat 2`, `iostat -xz 2`, crecimiento de filas.
- **Cadena causal:** muchos `INSERT` en lote -> PostgreSQL escribe WAL/datos -> sube escritura/I/O (`wa` en `vmstat`, `%util/await` en `iostat`), crece `stress_events`.

### 4) Lock Contention (estresar concurrencia/bloqueos)
- **Acción:** iniciar Lock Contention (workers/duración/hold).
- **Qué hace:** transacciones concurrentes que hacen `SELECT ... FOR UPDATE` y `UPDATE` sobre la misma fila en `stress_lock_demo`.
- **Recurso estresado:** sincronización de concurrencia (locks), tiempo de espera.
- **Observar:** `pg_stat_activity`, `pg_locks`.
- **Cadena causal:** varias transacciones compiten por la misma fila -> PostgreSQL serializa acceso con locks -> aparecen waits `Lock` y aumenta tiempo de espera (no necesariamente CPU alta).

## Consultas útiles (PostgreSQL)

```sql
-- Estado de conexiones
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;

-- Consultas activas largas
SELECT pid, now() - query_start AS duration, state, wait_event_type, left(query, 100)
FROM pg_stat_activity
WHERE state != 'idle'
ORDER BY duration DESC;

-- Bloqueos / lock waits
SELECT pid, wait_event_type, wait_event, state, left(query, 80)
FROM pg_stat_activity
WHERE wait_event_type = 'Lock';

-- Evidencia Insert Flood
SELECT count(*) FROM stress_events;

-- Evidencia Lock Contention
SELECT * FROM stress_lock_demo;
```

## Actividad 2 (Jupyter + IA)

- El notebook `training_ai_model.ipynb` está incluido en `miniproyecto/notebooks/` y se monta en Jupyter dentro de `work/analisis/`.
- El `entorno/jupyter/Dockerfile` ya instala `torch` y `torchvision` (CPU) + `psycopg2-binary`.
- Recomendado para **16 GB RAM** (hacer prueba corta antes de la corrida final):
  - `IMG_RESIZE = 2000` (o `2500` solo si hay margen y sin otras apps pesadas)
  - `BATCH_SIZE = 1`
  - `num_workers = 0` (o `1` máximo)
  - Cerrar apps y observar con `docker stats`/`htop` durante el entrenamiento.

## Evidencia por mecanismo

Además de los escenarios combinados, se recomienda capturar una corrida corta e individual para HTTP Flood, Query Flood, Insert Flood y Lock Contention. El procedimiento, parámetros y resultados esperados están en [`EVIDENCIA_MECANISMOS.md`](EVIDENCIA_MECANISMOS.md). El script opcional `scripts/capturar_mecanismos.sh` automatiza la generación de `vmstat`, `iostat`, `docker stats` y salidas de PostgreSQL.

## Entregables / configuración

- No incluir `.env` en entregables (solo `.env.example` y `.env.demo`, con credenciales de prueba).
- `STRESS_TARGET_URL` es opcional; por defecto el HTTP Flood usa el endpoint local del propio contenedor stress.
- Para análisis del informe usar métricas del SO/herramientas (`htop`, `vmstat`, `iostat`, `docker stats`, `pg_stat_activity`), no solo el dashboard.
