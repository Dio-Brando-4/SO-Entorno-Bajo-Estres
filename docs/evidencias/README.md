# Capturas de pantalla

Guarda aquí las evidencias del proyecto con estos nombres:

| Archivo | Qué debe mostrar |
|---|---|
| `01-dashboard.png` | Dashboard en `http://localhost:8080` con CPU, RAM, disco y base de datos conectada |
| `02-docker-ps.png` | Salida de `docker compose ps` con los cinco servicios |
| `03-pgadmin.png` | pgAdmin conectado al servidor y la tabla `metricas` visible |
| `04-jupyter.png` | Notebook `monitoreo.ipynb` ejecutado con la gráfica |
| `05-postgres.png` | Consulta SQL en pgAdmin o terminal mostrando los registros |
| `06-verificacion.png` | Salida de `./scripts/verificar.sh` |

Después de agregarlas, actualiza la sección **Capturas de pantalla** del `README.md` principal.

Las capturas del despliegue en Ubuntu se guardan en `ubuntu/` con los mismos nombres, para conservar las evidencias de ambos entornos.

## Mini-proyecto (Actividad 2)

Las evidencias reales del mini-proyecto están en `miniproyecto/actividad2/`. El inventario de capturas y archivos de texto, con su uso dentro del informe, está en [`miniproyecto/README.md`](miniproyecto/README.md).

Para completar la evidencia individual de cada mecanismo (HTTP Flood, Query Flood, Insert Flood y Lock Contention), usar:

```bash
./scripts/capturar_mecanismos.sh
```

El procedimiento manual y los resultados esperados están en [`../miniproyecto/EVIDENCIA_MECANISMOS.md`](../miniproyecto/EVIDENCIA_MECANISMOS.md). Al terminar, el script detiene los cuatro mecanismos y verifica que el panel ya no marque ninguno como activo.

Junto con las imágenes se incluyen los archivos generados (`vmstat_*.txt`, `iostat_*.txt`, `docker_stats_*.txt` y salidas de `pg_stat_activity`/`pg_locks`).

