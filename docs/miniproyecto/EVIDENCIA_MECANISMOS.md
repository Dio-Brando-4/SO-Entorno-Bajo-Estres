# Evidencia individual por mecanismo

El informe ya cubre los escenarios combinados, pero la rúbrica valora que se identifique el proceso causante y la métrica afectada **para cada mecanismo**. Esta guía permite capturar esa evidencia en 4 corridas cortas, sin repetir todo el experimento.

> Ejecutar esta guía en el equipo con 16 GB. En un equipo con menos RAM, no correr las cuatro corridas seguidas: puede bloquear Docker o dejar capturas incompletas.

## Antes de empezar

```bash
cd /ruta/al/repo/SO-Entorno-Bajo-Estres
docker compose up -d
./scripts/verificar.sh
```

Abre el panel en `http://localhost:3001` y verifica que los cuatro mecanismos aparezcan como `Detenido`.

También verifica que exista `iostat`:

```bash
command -v iostat
```

## 1) HTTP Flood solo

Objetivo: demostrar que el proceso `node/next-server` de `entorno_stress` consume CPU.

En el panel:

- Concurrencia: `16`
- Duración: `120 s`
- Intervalo: `50 ms`
- Trabajo CPU por petición: `1000`

Mientras esté activo, captura:

```bash
htop -d 2
# F5 = árbol, F4 = filtrar por docker/node
```

```bash
docker stats --no-stream
```

```bash
curl -s http://localhost:3001/api/stress/status \
  > docs/evidencias/miniproyecto/actividad2/mecanismo_http_status.txt
```

Resultado esperado en el informe:

- `entorno_stress` / `node` alto en CPU.
- Latencia del panel mayor que en reposo.
- `pg_stat_activity` puede mostrar conexiones activas por la consulta corta del target.

## 2) Query Flood solo

Objetivo: demostrar CPU alta de PostgreSQL y consultas `active`.

En el panel:

- Concurrencia: `10`
- Duración: `120 s`
- Intervalo: `100 ms`

Mientras esté activo:

```bash
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
"SELECT pid, now() - query_start AS duration, state, left(query, 100) AS query
 FROM pg_stat_activity
 WHERE state = 'active'
 ORDER BY duration DESC;"
```

Captura también `htop` filtrando por `postgres`.

Resultado esperado:

- `entorno_db` / `postgres` alto en CPU.
- Consultas `active` con JOINs sobre `stress_customers`, `stress_orders` y `stress_order_items`.

## 3) Insert Flood solo

Objetivo: demostrar ejecución de escrituras y presión sobre WAL/disco, aun si el NVMe no se satura.

En el panel:

- Tamaño lote: `500`
- Duración: `120 s`
- Intervalo: `100 ms`

Antes:

```bash
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
"SELECT count(*) AS filas_antes FROM stress_events;"
```

Durante:

```bash
vmstat 2 60 > docs/evidencias/miniproyecto/actividad2/vmstat_insert_solo.txt
iostat -xz 2 60 > docs/evidencias/miniproyecto/actividad2/iostat_insert_solo.txt
```

Después:

```bash
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
"SELECT count(*) AS filas_despues FROM stress_events;"
```

Resultado esperado:

- Aumento claro de `bo` en `vmstat`.
- Aumento de `w/s`, `wkB/s` y `w_await` en `iostat`.
- Crecimiento de `stress_events`.
- Si `%util` e `iowait` siguen bajos, explicar que el NVMe absorbió la carga.

## 4) Lock Contention solo

Objetivo: demostrar esperas por bloqueo sin confundirlas con CPU alta.

En el panel:

- Workers: `8`
- Duración: `120 s`
- Hold lock: `1500 ms`

Durante:

```bash
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
SELECT state, wait_event_type, count(*)
FROM pg_stat_activity
GROUP BY state, wait_event_type
ORDER BY count(*) DESC;

SELECT pid, relation::regclass, mode, granted
FROM pg_locks
WHERE NOT granted;

SELECT pid, now() - query_start AS duration, state, wait_event_type, left(query, 100) AS query
FROM pg_stat_activity
WHERE wait_event_type = 'Lock'
ORDER BY duration DESC;
SQL
```

Resultado esperado:

- Sesiones en estado `active` con `wait_event_type = Lock`.
- Filas en `pg_locks` con `granted = false`.
- CPU de PostgreSQL no necesariamente alta: el cuello es sincronización, no cálculo.

## Plantilla para el informe

Agrega una tabla corta como esta en Resultados:

| Mecanismo | Proceso causante | Métrica principal | Evidencia |
|---|---|---|---|
| HTTP Flood | `node/next-server` en `entorno_stress` | CPU del contenedor y latencia | `htop`, `docker stats`, dashboard |
| Query Flood | `postgres` en `entorno_db` | CPU y sesiones `active` | `htop`, `pg_stat_activity` |
| Insert Flood | `postgres` WAL writer/checkpointer | `bo`, `w/s`, `wkB/s`, filas insertadas | `vmstat`, `iostat`, `count(*)` |
| Lock Contention | Transacciones `postgres` | `Lock` waits y `pg_locks.granted=false` | `pg_stat_activity`, `pg_locks` |
