# Evidencia individual por mecanismo (Actividad 2)

Capturas y salidas generadas con `./scripts/capturar_mecanismos.sh`: una corrida corta por cada mecanismo de estrés, sin el notebook, para asociar cada carga con su proceso y su métrica.

Configuración usada (la misma de `docs/miniproyecto/EVIDENCIA_MECANISMOS.md`):

| Mecanismo | Parámetros |
|---|---|
| HTTP Flood | concurrencia 16, 120 s, intervalo 50 ms, work 1000 |
| Query Flood | concurrencia 10, 120 s, intervalo 100 ms |
| Insert Flood | lote 500, 120 s, intervalo 100 ms |
| Lock Contention | 8 workers, 120 s, hold 1500 ms |

Durante cada corrida se registraron `vmstat 2 40`, `iostat -xz 2 40`, `docker stats --no-stream` cada ~2 s, el `status` del panel y salidas de PostgreSQL (`pg_stat_activity`, `pg_locks`). En Query y Lock se añadió un muestreo repetido cada ~0.5 s (`pg_*_muestras.txt`). Las capturas `captura_*.png` muestran `htop` y el panel en vivo (`docker stats` + procesos + PostgreSQL) tomados con la carga activa.

## Archivos

```text
captura_http_flood.png      captura_query_flood.png
captura_insert_flood.png    captura_lock_contention.png

vmstat_http.txt  iostat_http.txt  docker_stats_http.txt  status_http.txt  pg_http.txt
vmstat_query.txt iostat_query.txt docker_stats_query.txt status_query.txt pg_query.txt pg_query_muestras.txt
vmstat_insert.txt iostat_insert.txt docker_stats_insert.txt status_insert.txt pg_insert.txt
insert_count_antes.txt  insert_count_despues.txt
vmstat_locks.txt iostat_locks.txt docker_stats_locks.txt status_locks.txt pg_locks.txt pg_locks_muestras.txt

start_*.json  stop_*.json  stop_all.json  status_final.json
```

## Resultados observados

| Mecanismo | Proceso causante | Evidencia principal |
|---|---|---|
| HTTP Flood | `node/next-server` en `entorno_stress` | `entorno_stress` hasta 100.1 % CPU (prom. 75.0 %) en `docker_stats_http.txt`; `status_http.txt` con `running=true` y 4 433 peticiones en el muestreo; total final 15 842 peticiones y 0 errores en `status_final.json`; `htop` en `captura_http_flood.png` |
| Query Flood | `postgres` en `entorno_db` | `entorno_db` hasta 86.5 % CPU (prom. 57.4 %); 10 480 consultas en el muestreo y 16 179 al final, sin errores; muestreo con 0–1 sesiones `active` porque cada consulta dura pocos milisegundos; `captura_query_flood.png` y `pg_query_muestras.txt` |
| Insert Flood | `postgres` (escritura WAL/datos) | 1 517 000 → 1 907 500 filas en `stress_events` (+390 500); 116 000 inserts en el muestreo y 391 000 al final; `iostat` con pico 308 w/s, 36 904 kB/s (~36 MB/s), `w_await` 9.3 ms y `%util` 3.4 %; `bo` máx. 36 908 en `vmstat` |
| Lock Contention | transacciones `postgres` sobre `stress_lock_demo` | 7 sesiones `active` con `wait_event_type = Lock` y 7 entradas `granted = false` en `pg_locks` durante las 12 muestras (`pg_locks_muestras.txt`); `entorno_db` ≤ 31 % CPU: el cuello es sincronización, no CPU |

Notas:

- El NVMe absorbió la escritura de Insert Flood (`%util` bajo, `iowait` 0 %), por lo que el cuello de botella no fue el disco.
- En Query Flood las consultas duran pocos milisegundos, así que el número de sesiones `active` en un instante dado es bajo (0–1); la carga se confirma por las consultas ejecutadas, la CPU de `entorno_db` y las sesiones activas capturadas.
- Los archivos `status_*.txt` son cortes tomados con el mecanismo activo; los totales de la corrida completa están en `status_final.json`.
- El script termina deteniendo todos los mecanismos y verificando que no quede ninguno activo (`status_final.json`).
