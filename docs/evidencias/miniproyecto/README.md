# Evidencias del mini-proyecto (Actividad 2)

Esta carpeta contiene las capturas usadas en el informe IEEE. El informe referencia 20 figuras; todas están en `actividad2/`.

## Evidencia ya incluida y su uso en el informe

| Escenario | Archivos principales | Uso en el informe |
|---|---|---|
| Línea base | `actividad2/base_reposo.png`, `base_htop.jpeg`, `base_vmstat.png`, `base_iostat.png`, `base_libre.jpeg` | Estado inicial, CPU/RAM/disco en reposo |
| Notebook solo | `actividad2/jupyter_final.png`, `modelo_creado.jpeg`, `modelo_reducido.png`, `notebook_setup.jpeg`, `error_numworkers.png` | Ajustes del modelo y ejecución de PyTorch |
| Ejecución simultánea | `actividad2/concurrente_preparacion1.png`, `concurrente_monitoreo1.png`, `concurrente_dashboard_pgadmin.png`, `concurrente_jupyter.png` | S3: HTTP + Query + entrenamiento |
| Optimización | `actividad2/optimizado_monitoreo.png`, `optimizado_dashboard_pgadmin.png`, `optimizado_vmstat_dockerstats.png` | S4: `docker update --cpus 1.0` |
| Recuperación | `actividad2/recuperacion-cargas-detenidas.png`, `recuperacion-2min-monitoreo.png`, `recuperacion-reinicio-kernel.png`, `recuperacion-limite-retirado.png` | S5: CPU vs RAM y retiro del límite |
| BD sin notebook | `actividad2/io_locks_pgadmin_locks.png`, `io_locks_pgadmin_estados.png`, `io_locks_monitoreo.png`, `io_locks_pg_stat_activity_terminal.png`, `io_locks_conteo_final.png` | S6: Query + Insert + Locks |

Los archivos de texto correspondientes están en `actividad2/` con los siguientes nombres:

```text
vmstat_baseline.txt
vmstat_estres.txt
iostat_baseline.txt
vmstat_notebook_solo.txt
iostat_notebook_solo.txt
vmstat_concurrente.txt
iostat_concurrente.txt
vmstat_optimizado.txt
docker_stats_optimizado.txt
vmstat_recuperacion.txt
docker_stats_recuperacion.txt
free_baseline.txt
free_recuperacion.txt
free_post_reinicio_kernel.txt
pg_stat_activity_flood.txt
iostat_insert_flood.txt
vmstat_insert_flood.txt
```

## Evidencia pendiente recomendada

El informe ya demuestra el escenario combinado y el escenario de BD sin notebook, pero no deja una captura independiente para cada mecanismo. Antes de entregar, captura como mínimo:

1. **HTTP Flood solo**: `htop`/`docker stats` con `entorno_stress`/`node` arriba.
2. **Query Flood solo**: `pg_stat_activity` con consultas `active` y CPU de `entorno_db`.
3. **Insert Flood solo**: `vmstat`/`iostat` + conteo de `stress_events` antes/después.
4. **Lock Contention solo**: `pg_locks WHERE NOT granted` y `pg_stat_activity WHERE wait_event_type = 'Lock'`.

El procedimiento y comandos están en [`../../miniproyecto/EVIDENCIA_MECANISMOS.md`](../../miniproyecto/EVIDENCIA_MECANISMOS.md).

## Limpieza sugerida

Los archivos `WhatsApp Image ...` y las capturas `*_preparacion2/3` son material de trabajo. No los borres sin revisarlos, pero para la entrega final conviene conservar principalmente las figuras referenciadas en el informe y las nuevas capturas por mecanismo.
