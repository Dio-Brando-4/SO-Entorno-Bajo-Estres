# Gestión de Procesos y Monitoreo de Recursos en un Servidor de Aplicaciones Bajo Estrés con Contenedores Docker sobre Linux

**Johan Benitez Quiñonez (202569163) y Diego Garzón Marín (202569159)** · Universidad del Valle, Sede Tuluá · Ingeniería de Sistemas · Sistemas Operativos 2026-2 · Docente: Julian Enrique Castro Segura · Diciembre de 2026

**Resumen—** Este artículo presenta el diseño y la evaluación de un servidor de aplicaciones multicapa bajo estrés, construido con contenedores Docker sobre Arch Linux (12 CPU lógicas y 14.9 GiB de RAM). Se desarrolló una aplicación web en Next.js 14 que genera cuatro tipos de carga (HTTP Flood, Query Flood, Insert Flood y Lock Contention) contra PostgreSQL 16, y se ejecutó junto con el entrenamiento de una red neuronal convolucional en PyTorch dentro de JupyterLab. Con htop, vmstat, iostat, docker stats y pg\_stat\_activity se midieron seis escenarios: línea base, solo notebook, ejecución simultánea, optimización, recuperación y carga de base de datos sin notebook. La ejecución simultánea elevó la CPU de usuario de 3.8 % a 47.5 %, la cola de procesos ejecutables hasta 19 y la latencia del HTTP Flood de 4–8 ms a 400 ms. Limitar el contenedor de Jupyter a una CPU (docker update --cpus 1.0) redujo la CPU de usuario a 16.2 % y la latencia a 6–8 ms, a costa de un entrenamiento más lento. La memoria de Jupyter solo se liberó al reiniciar el kernel, y nueve sesiones quedaron esperando bloqueos de fila bajo Lock Contention. Los resultados muestran que el cuello de botella depende de la carga: CPU y memoria en la ejecución simultánea, y bloqueos en la base de datos cuando solo opera la aplicación web.

**Abstract—** This paper presents the design and evaluation of a multi-tier application server under stress, built with Docker containers on Linux (Arch Linux, 12 logical CPUs, 14.9 GiB RAM). A Next.js 14 web application generates four load types (HTTP Flood, Query Flood, Insert Flood and Lock Contention) against PostgreSQL 16 and runs alongside the training of a convolutional neural network in PyTorch inside JupyterLab. Using htop, vmstat, iostat, docker stats and pg\_stat\_activity, six scenarios were measured. Concurrent execution raised user CPU from 3.8 % to 47.5 %, the run queue up to 19 and HTTP Flood latency from 4–8 ms to 400 ms. Capping the Jupyter container to one CPU (docker update --cpus 1.0) reduced user CPU to 16.2 % and latency to 6–8 ms, at the cost of slower training. Jupyter’s memory was released only after restarting the kernel, and nine sessions waited on row locks under Lock Contention. The bottleneck depends on the workload: CPU and memory in concurrent execution, and locking in the database when only the web application runs.

**Palabras clave—** Docker, Linux, gestión de procesos, monitoreo de recursos, PostgreSQL, PyTorch, pruebas de estrés.

## I. Introducción

Los servidores de producción rara vez ejecutan un único servicio. Un mismo host suele alojar un servidor web, una base de datos y tareas de análisis o aprendizaje automático, y todos comparten CPU, memoria y disco. Cuando coinciden en el tiempo, el sistema operativo debe arbitrar entre ellos, y el resultado visible es mayor latencia, entrenamientos más lentos, uso de swap y, en el caso extremo, la terminación de procesos por falta de memoria.

Este trabajo aborda el problema de detectar, explicar y mitigar esa contención en un host Linux que ejecuta servicios en contenedores Docker. Se construyó un entorno con un servidor web (Next.js), una base de datos (PostgreSQL 16), un administrador (pgAdmin) y un entorno de análisis (JupyterLab con PyTorch). Sobre él se diseñó una aplicación web que genera cuatro tipos de carga y se ejecutó junto con el entrenamiento de una red neuronal convolucional para inducir saturación de recursos.

El objetivo general es aplicar técnicas de monitoreo y administración de procesos en Linux para identificar, analizar y gestionar situaciones de sobrecarga, tomando decisiones fundamentadas. Los objetivos específicos son: (OE1) configurar y validar el entorno de contenedores; (OE2) implementar la aplicación de estrés; (OE3) ejecutar simultáneamente la aplicación y el entrenamiento; (OE4) usar htop, vmstat, iostat, docker stats y pg\_stat\_activity para identificar los procesos causantes; y (OE5) aplicar estrategias de gestión y documentar su impacto.

El artículo se organiza así: la Sección II resume el marco teórico, la III describe el entorno y el procedimiento, la IV presenta los resultados, la V los analiza y la VI expone las conclusiones.

## II. Marco teórico

### A. Gestión de procesos en Linux

El planificador de tiempo compartido de Linux reparte la CPU entre las tareas ejecutables de forma proporcional a su peso, que se deriva del valor nice (de -20 a 19) \[1\], \[3\]. Un proceso puede estar en ejecución (R), dormido (S) o en espera ininterrumpible de E/S (D). El load average es el promedio, en 1, 5 y 15 minutos, de las tareas en ejecución o listas para ejecutarse (más las que están en estado D); cuando supera el número de CPU lógicas, hay tareas esperando CPU \[11\]. La memoria se administra con paginación, caché de página y swap. Si la presión de memoria no se resuelve recuperando caché o intercambiando páginas, el OOM Killer termina procesos \[1\], \[2\].

### B. Monitoreo de recursos

htop muestra la CPU por núcleo, la memoria, el árbol de procesos y el load average. vmstat reporta la cola de procesos ejecutables (r), la memoria (swpd, free, buff, cache), el intercambio (si y so, en KiB/s), los bloques de E/S (bi y bo), las interrupciones y cambios de contexto (in y cs) y el reparto de CPU (us, sy, id, wa) \[8\]. iostat -x informa por dispositivo las operaciones por segundo, el rendimiento, el tiempo de espera (await) y el porcentaje de utilización (%util) \[11\]. docker stats lee de los cgroups la CPU, la memoria y la E/S de cada contenedor \[4\], \[10\]. En PostgreSQL, pg\_stat\_activity expone el estado de cada sesión y su evento de espera, y pg\_locks los bloqueos concedidos y pendientes \[6\], \[7\].

### C. Docker y virtualización ligera

Los contenedores comparten el kernel del anfitrión. Se aíslan con namespaces y sus recursos se limitan con cgroups \[4\], \[10\]. El comando docker update --cpus N fija una cuota de CPU para el contenedor (en cgroups v2, el parámetro cpu.max), y el kernel frena (throttling) a sus procesos al agotarla \[4\], \[5\]. Como no hay hipervisor, la contención entre contenedores es observable directamente desde el host.

### D. Concurrencia y escritura en PostgreSQL

PostgreSQL usa MVCC, por lo que las lecturas no bloquean las escrituras. Sin embargo, SELECT ... FOR UPDATE toma bloqueos de fila que serializan a las transacciones que compiten por la misma fila \[7\]. Las modificaciones se registran primero en el registro de escritura anticipada (WAL), que se escribe de forma secuencial \[12\].

## III. Metodología

### A. Entorno

Las pruebas se ejecutaron en un único equipo con Arch Linux (kernel 6.18.68-1-lts), 12 CPU lógicas, 14.9 GiB de RAM, 4 GiB de swap y disco NVMe. Docker Compose levanta seis servicios: db (PostgreSQL 16), app (Node/Express), web (Nginx), pgadmin, jupyter (JupyterLab con PyTorch para CPU) y stress (aplicación Next.js 14 en el puerto 3001). El servicio stress se añadió al docker-compose.yml sin modificar los existentes.

### B. Aplicación de estrés (Actividad 1)

La aplicación usa Next.js 14 con App Router y TypeScript, y se conecta a PostgreSQL con el driver nativo pg. Implementa los cuatro mecanismos de la Tabla I.

**Tabla I. Mecanismos de carga**

| Mecanismo | Qué ejecuta | Recurso objetivo | Métrica observada |
| --- | --- | --- | --- |
| HTTP Flood | Peticiones concurrentes a /api/stress/target (cálculo de CPU y consulta corta a PostgreSQL) | CPU del proceso Node.js | CPU de next-server, latencia |
| Query Flood | SELECT con JOIN entre stress\_customers, stress\_orders y stress\_order\_items, con COUNT, SUM, AVG, GROUP BY y ORDER BY | CPU de postgres | CPU de entorno\_db, sesiones active |
| Insert Flood | INSERT por lotes en stress\_events | Escritura y WAL | wkB/s y w\_await en iostat, filas insertadas |
| Lock Contention | Transacciones concurrentes con SELECT ... FOR UPDATE y UPDATE sobre una misma fila de stress\_lock\_demo, con retención configurable | Sincronización | pg\_stat\_activity (Lock), pg\_locks |

Un panel web permite iniciar y detener cada mecanismo y configurar su concurrencia, duración, intervalo, tamaño de lote, número de workers y retención del bloqueo. Muestra además la CPU y la RAM aproximadas del contenedor stress, las conexiones activas y los bloqueos en espera.

### C. Notebook de entrenamiento (Actividad 2)

El notebook genera imágenes sintéticas de 2000×2000 píxeles (IMG\_SIZE = 2000, unos 48 MB por imagen) y entrena durante 3 épocas con BATCH\_SIZE = 1 sobre 50 muestras, con el optimizador Adam (tasa de aprendizaje 0.001). La red tiene tres capas convolucionales (64, 128 y 256 filtros), un pooling adaptativo de 16×16 y tres capas densas (65536→4096→4096→10), lo que suma unos 285.6 millones de parámetros (aproximadamente 1.1 GB en float32). El notebook original, con pooling de 32×32 y num\_workers = 2, falló durante la preparación (Fig. 15). Se corrigió reduciendo el pooling a 16×16 (Fig. 16) y fijando num\_workers = 0.

### D. Instrumentación y escenarios

En cada escenario se registraron con tee las salidas de vmstat 2 60 e iostat -xz 2 60, y se capturaron htop, docker stats y pg\_stat\_activity. Se descartó la primera muestra de cada archivo, porque vmstat e iostat la calculan como promedio desde el arranque, y se obtuvieron promedios y máximos. Los escenarios fueron:

- **S1, línea base:** sistema en reposo.
- **S2, solo notebook:** entrenamiento sin la aplicación de estrés.
- **S3, simultáneo:** HTTP Flood (concurrencia 32, intervalo 100 ms, 600 s) y Query Flood (concurrencia 10, intervalo 300 ms, 600 s) junto con el entrenamiento.
- **S4, optimizado:** con S3 en curso, se aplicó docker update --cpus 1.0 al contenedor entorno\_jupyter.
- **S5, recuperación:** se detuvieron las cargas, se interrumpió el kernel y, tras 2 minutos, se tomaron las métricas; después se reinició el kernel y se retiró el límite de CPU.
- **S6, base de datos sin notebook:** Query Flood (concurrencia 30, intervalo 100 ms), Insert Flood (lote de 1000, intervalo 100 ms) y Lock Contention (10 workers, retención de 1500 ms), durante 180 s.

## IV. Resultados

### A. Comparación entre escenarios

La Tabla II resume vmstat en los seis escenarios.

**Tabla II. Promedios de vmstat por escenario**

| Escenario | Muestras | r (prom. / máx.) | us % | sy % | id % | wa % | RAM libre mín. (MB) | Swap máx. (MB) | so > 0 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1 Línea base | 4 | 1.2 / 2 | 3.8 | 2.8 | 93.8 | 0.0 | 2289 | 1464 | No |
| S2 Solo notebook | 89 | 5.4 / 11 | 32.3 | 12.2 | 55.4 | 0.0 | 257 | 2025 | No |
| S3 Simultáneo | 59 | 8.7 / 19 | 47.5 | 15.3 | 37.3 | 0.0 | 273 | 2442 | 3 muestras |
| S4 Optimizado | 14 | 1.4 / 4 | 16.2 | 5.2 | 78.8 | 0.0 | 639 | 2440 | No |
| S5 Recuperación | 4 | 0.8 / 1 | 1.5 | 2.0 | 97.0 | 0.0 | 2121 | 2427 | No |
| S6 BD sin notebook | 59 | 2.1 / 12 | 11.8 | 4.5 | 83.1 | 0.5 | 5059 | 2339 | No |

El archivo de S2 reúne varias corridas consecutivas de vmstat.

### B. Línea base y notebook solo

En reposo el sistema tuvo 93.8 % de CPU libre, 6.3 GiB de RAM usada y 1.3 GiB de swap ocupado (Fig. 1 y 2). Con el notebook solo, el proceso de entrenamiento alcanzó 5.03 GB de RAM, la RAM del sistema subió a 75.2 % y la CPU del sistema a 49.2 % (Fig. 3). La pérdida promedio de la tercera época fue 2.3197. vmstat registró una cola de 5.4 procesos en promedio y no hubo intercambio activo (si = so = 0).

### C. Ejecución simultánea

Con ambas cargas activas, la CPU de usuario subió a 47.5 % y la cola de procesos ejecutables llegó a 19, con 12 de 59 muestras por encima de las 12 CPU lógicas (Fig. 5). En htop se observaron seis procesos de Python al \~100 % cada uno, además de next-server y varios procesos postgres, y el load average llegó a 9.67. Las latencias del panel pasaron de 4–8 ms (HTTP) y 5–7 ms (consultas) con la aplicación sola a 400 ms y 143 ms (Fig. 6). La memoria del sistema llegó a 11.8 GiB de 14.9 GiB y la RAM libre bajó a 273 MB. El intercambio hacia swap (so > 0) apareció solo en 3 de 59 muestras, con un máximo de 10 648 KiB/s. No se activó el OOM Killer.

**Tabla III. Métricas por contenedor y del sistema**

| Métrica | S3 Simultáneo | S4 Optimizado | S5 Recuperación |
| --- | --- | --- | --- |
| entorno\_jupyter, CPU | 422.7 % | 98.8 % | 0.25 % |
| entorno\_jupyter, RAM | 4.03 GiB | 4.27 GiB | 4.74 GiB |
| entorno\_stress, CPU | 93.6 % | 68.0 % | 0.7 % |
| entorno\_db, CPU | 26.0 % | 24.6 % | 0.2 % |
| Latencia HTTP Flood | 400 ms | 6–8 ms | — |
| Latencia Query Flood | 143 ms | 11–14 ms | — |
| Load average (1 min) | 9.67 | 4.80 | 1.39 |
| Memoria del sistema (htop) | 11.8 GiB | 10.2 GiB | 11.0 GiB |

### D. Optimización

Con las cargas aún activas se ejecutó docker update --cpus 1.0 entorno\_jupyter. La CPU del contenedor bajó de 422.7 % a 98.8 %, la CPU de usuario del sistema de 47.5 % a 16.2 %, la cola de procesos promedio de 8.7 a 1.4 y el load average de 9.67 a 4.80 (Fig. 8 a 10). La latencia del HTTP Flood cayó a 6–8 ms y la del Query Flood a 11–14 ms (Fig. 9). El entrenamiento continuó, ahora más lento. No se midió el tiempo por lote.

### E. Recuperación

Tras detener las cargas e interrumpir el kernel, a los 2 minutos la CPU de los tres contenedores principales estaba por debajo de 1 % y el load average en 1.39 (Fig. 11 y 12). La RAM no se liberó: entorno\_jupyter mantuvo 4.74 GiB y el sistema 11 GiB usados, con 3.6 GiB disponibles. Solo tras reiniciar el kernel el contenedor bajó a 220 MiB y el sistema a 6.7 GiB usados, con 8.2 GiB disponibles (Fig. 13). El swap siguió ocupando 2.4 GiB sin actividad de intercambio (si = so = 0). Para retirar el límite de CPU, docker update --cpus 0 no tuvo efecto (NanoCpus siguió en 1 000 000 000); fue necesario fijar --cpus 12, equivalente a las 12 CPU lógicas (Fig. 14).

### F. Carga de base de datos sin notebook (S6)

La Tabla IV resume la corrida con Query Flood, Insert Flood y Lock Contention.

**Tabla IV. Resultados del escenario S6**

| Métrica | Valor |
| --- | --- |
| CPU del sistema | us 11.8 %, sy 4.5 %, id 83.1 % |
| Cola de procesos r | prom. 2.1, máx. 12 |
| iowait | prom. 0.5 %, máx. 1.8 % |
| Escritura a disco (nvme0n1) | prom. 4.7 MB/s, pico 25.8 MB/s |
| w/s | prom. 58, máx. 231 |
| w\_await máximo | 19 ms |
| %util máximo | 23.4 % |
| entorno\_db, CPU | 121 % |
| Sesiones | 10 active, 9 en espera de Lock, 9 bloqueos sin conceder |
| Filas en stress\_events | 0 → 1 517 000 (unas 8 400 por segundo) |

Las nueve sesiones en espera ejecutaban SELECT contador FROM stress\_lock\_demo WHERE id = 1 FOR UPDATE; ocho esperaban por tuple y una por transactionid, y había una sesión idle in transaction (Fig. 17 a 19).

### G. Evidencia individual por mecanismo

Además de los escenarios combinados, se ejecutó en el equipo con 16 GB una corrida corta e individual para cada mecanismo con `./scripts/capturar_mecanismos.sh`. Cada corrida duró 120 s y registró `htop`, `docker stats`, `vmstat`, `iostat`, el estado del panel y salidas de `pg_stat_activity` / `pg_locks`. Los archivos quedaron en `docs/evidencias/miniproyecto/actividad2/mecanismos/`; la Tabla V resume la relación causante y la Tabla VI presenta los resultados observados.

**Tabla V. Relación entre mecanismo, proceso y métrica**

| Mecanismo | Proceso causante | Métrica principal | Evidencia |
| --- | --- | --- | --- |
| HTTP Flood | `node/next-server` en `entorno_stress` | CPU del contenedor y latencia HTTP | Fig. 21, `docker stats`, panel |
| Query Flood | `postgres` en `entorno_db` | CPU y sesiones `active` | Fig. 22, `pg_query_muestras.txt` |
| Insert Flood | `postgres` WAL writer/checkpointer | `bo`, `w/s`, `wkB/s`, filas insertadas | Fig. 23, `vmstat`, `iostat`, `count(*)` |
| Lock Contention | Transacciones `postgres` | `Lock` waits y `granted = false` | Fig. 24, `pg_locks_muestras.txt` |

**Tabla VI. Resultados de las corridas individuales**

| Mecanismo | Resultado principal |
| --- | --- |
| HTTP Flood | `entorno_stress` alcanzó 100.1 % de CPU (promedio 75.0 %). Se completaron 15 842 peticiones sin errores (Fig. 21). |
| Query Flood | `entorno_db` alcanzó 86.5 % de CPU (promedio 57.4 %) y ejecutó 16 179 consultas sin errores. Las muestras de `pg_stat_activity` solo capturaron 0–1 sesiones `active` porque cada consulta dura pocos milisegundos (Fig. 22). |
| Insert Flood | `stress_events` pasó de 1 517 000 a 1 907 500 filas. El pico fue 308 escrituras/s, 36 904 kB/s y `w_await` de 9.3 ms, con `%util` de 3.4 % y `bo` máximo de 36 908 (Fig. 23). El NVMe absorbió la carga, por lo que el cuello no fue el disco. |
| Lock Contention | Las 12 muestras registraron 7 sesiones `active` con `wait_event_type = Lock` y 7 entradas con `granted = false` sobre `stress_lock_demo`; la CPU de `entorno_db` no superó 31 %. El cuello fue la sincronización, no el cálculo (Fig. 24). |

El script terminó con `stop_all` correcto y `status_final.json` marcando los cuatro mecanismos como detenidos, con 0 errores en todas las corridas.

## V. Análisis

### A. Cadena causal de la ejecución simultánea

**Acción:** se iniciaron HTTP Flood y Query Flood y, en paralelo, el entrenamiento. **Procesos afectados:** python (Jupyter), next-server (Node.js) y los procesos postgres. **Recurso saturado:** la CPU. Durante el paso de backpropagation, PyTorch mantuvo seis hilos de cálculo al \~100 % cada uno, lo que representa unos 4.2 núcleos según docker stats (422.7 %). A esa demanda se sumaron next-server (93.6 %) y postgres (26 %). **Métricas:** la cola r llegó a 19, el load average a 9.67 y la CPU de usuario a 47.5 %. **Consecuencia:** el planificador reparte la CPU por pesos, de modo que next-server y postgres reciben menos tiempo del que necesitan y las peticiones esperan. De ahí que la latencia pasara de unos 6 ms a 400 ms. El entrenamiento, que usa hilos de larga duración, sufre menos esa competencia.

La memoria fue el segundo recurso bajo presión. Entrenar el modelo requirió unos 5 GB de RAM (pesos, gradientes y estados de Adam), y la caché de página pasó de 6.5 GiB en reposo a 2.1 GiB, porque el kernel la recuperó para atender la demanda. El swap ocupado subió de 1.3 a 2.4 GiB. El intercambio activo fue mínimo (3 de 59 muestras), de modo que hubo presión de memoria, pero no colapso ni OOM Killer.

### B. Justificación de la decisión de optimización

Se eligió limitar la CPU de Jupyter porque la causa dominante era la CPU y no la memoria (so casi nulo y RAM libre suficiente). Se prefirió docker update --cpus 1.0 a renice porque la cuota se aplica en caliente y acota el consumo total del contenedor, mientras que renice solo cambia la prioridad relativa y no impide que los seis hilos ocupen núcleos libres. El efecto fue inmediato: se liberaron unos 3 núcleos, la cola bajó de 8.7 a 1.4 y la latencia regresó al orden de los milisegundos. El costo es que el entrenamiento se ejecuta con una sola CPU y tarda más, un compromiso razonable cuando la prioridad es mantener el servicio web. Para una carga de memoria sería más adecuado limitar la RAM del contenedor o reducir IMG\_SIZE.

### C. Recuperación asimétrica

La CPU se recupera en cuanto cesa la demanda: a los 2 minutos todos los contenedores estaban por debajo de 1 %. La memoria no. Interrumpir el kernel detiene el cálculo, pero el proceso conserva el modelo y los datos, por lo que entorno\_jupyter siguió con 4.74 GiB hasta reiniciar el kernel. El swap tampoco se vació, porque Linux no devuelve las páginas a RAM hasta que algún proceso las necesita. La lección operativa es que detener una carga no equivale a liberar sus recursos. El hecho de que --cpus 0 no retirara el límite muestra además que docker update requiere un valor explícito para revertir una cuota.

### D. Cuellos de botella en la base de datos

Con Query Flood, entorno\_db llegó a 121 % de CPU, repartido en unos diez procesos postgres de \~10–14 % cada uno, y pg\_stat\_activity mostró 10 sesiones active. Con Lock Contention, nueve transacciones esperaban el bloqueo de la misma fila y avanzaban de una en una, con la retención de 1500 ms; el cuello de botella fue de sincronización y no de CPU. Con Insert Flood se insertaron 1.5 millones de filas en 180 s. El disco subió de unos 300 kB/s a un promedio de 4.7 MB/s, con picos de 25.8 MB/s y w\_await de hasta 19 ms, pero el %util máximo fue 23.4 % y el iowait de 1.8 %. El NVMe absorbió la escritura secuencial del WAL sin saturarse, de modo que en este equipo el I/O no fue el cuello de botella.

### E. Limitaciones

Cada escenario se ejecutó una sola vez, sin repeticiones. La línea base y la recuperación tienen pocas muestras (4 cada una). No se midió el tiempo por lote del entrenamiento, por lo que el costo de la optimización no está cuantificado. Las latencias provienen del panel de la aplicación y las métricas del panel corresponden al contenedor stress, no al sistema. El swap ya estaba ocupado antes de S3 (2.4 GiB), lo que atenúa la lectura de so. HTTP Flood no se activó en S6.

## VI. Conclusiones

- La contención de recursos entre contenedores es observable y medible desde el host. La ejecución simultánea elevó la CPU de usuario de 3.8 % a 47.5 %, la cola de procesos hasta 19 y la latencia de la aplicación de 4–8 ms a 400 ms, con la CPU como recurso dominante.
- Limitar la CPU de un contenedor con docker update --cpus 1.0 fue una medida eficaz y reversible: devolvió la latencia a 6–8 ms y bajó la cola de procesos a 1.4, a costa de un entrenamiento más lento.
- La recuperación de CPU es inmediata, pero la de memoria exige liberar el proceso; en este caso, reiniciar el kernel de Jupyter redujo la RAM del contenedor de 4.74 GiB a 220 MiB.
- El cuello de botella depende de la carga: CPU y memoria en la ejecución simultánea, y bloqueos de fila en la base de datos con Lock Contention. El disco NVMe no se saturó con 1.5 millones de inserciones.
- Como trabajo futuro se propone medir el tiempo por lote antes y después de la optimización, repetir cada escenario para obtener intervalos de confianza, comparar con renice y con límites de memoria, y añadir un monitoreo continuo (por ejemplo, cAdvisor y Prometheus).

## Referencias

&#91;1\] A. Silberschatz, P. B. Galvin y G. Gagne, *Operating System Concepts*, 10.ª ed. Hoboken, NJ, EE. UU.: Wiley, 2018.

&#91;2\] A. S. Tanenbaum y H. Bos, *Modern Operating Systems*, 4.ª ed. Boston, MA, EE. UU.: Pearson, 2015.

&#91;3\] M. Kerrisk, *The Linux Programming Interface*. San Francisco, CA, EE. UU.: No Starch Press, 2010.

&#91;4\] «Control Group v2», *The Linux Kernel documentation*. \[En línea\]. Disponible: https://docs.kernel.org/admin-guide/cgroup-v2.html

&#91;5\] «docker container update», *Docker Documentation*. \[En línea\]. Disponible: https://docs.docker.com/reference/cli/docker/container/update/

&#91;6\] «Monitoring Database Activity», *PostgreSQL 16 Documentation*. \[En línea\]. Disponible: https://www.postgresql.org/docs/16/monitoring-stats.html

&#91;7\] «Explicit Locking», *PostgreSQL 16 Documentation*. \[En línea\]. Disponible: https://www.postgresql.org/docs/16/explicit-locking.html

&#91;8\] «vmstat(8) — Linux manual page». \[En línea\]. Disponible: https://man7.org/linux/man-pages/man8/vmstat.8.html

&#91;9\] A. Paszke *et al.*, «PyTorch: An imperative style, high-performance deep learning library», en *Advances in Neural Information Processing Systems 32 (NeurIPS 2019)*, 2019, pp. 8024–8035.

&#91;10\] D. Merkel, «Docker: Lightweight Linux containers for consistent development and deployment», *Linux Journal*, n.º 239, mar. 2014.

&#91;11\] B. Gregg, *Systems Performance: Enterprise and the Cloud*, 2.ª ed. Boston, MA, EE. UU.: Addison-Wesley, 2020.

&#91;12\] «Write-Ahead Logging (WAL)», *PostgreSQL 16 Documentation*. \[En línea\]. Disponible: https://www.postgresql.org/docs/16/wal-intro.html

## Anexo A. Figuras y pies de figura

| Fig. | Archivo | Pie de figura |
| --- | --- | --- |
| 1 | base\_reposo.png | Línea base: htop con el sistema en reposo |
| 2 | base\_vmstat.png, base\_iostat.png | Línea base: salidas de vmstat e iostat |
| 3 | jupyter\_final.png | Entrenamiento solo: Jupyter finalizado, htop, docker stats e iostat |
| 4 | concurrente\_preparacion1.png | Preparación de la ejecución simultánea |
| 5 | concurrente\_monitoreo1.png | Ejecución simultánea: htop, docker stats, vmstat e iostat |
| 6 | concurrente\_dashboard\_pgadmin.png | Ejecución simultánea: panel de la aplicación y pg\_stat\_activity |
| 7 | concurrente\_jupyter.png | Ejecución simultánea: entrenamiento en curso en Jupyter |
| 8 | optimizado\_monitoreo.png | Con docker update --cpus 1.0: htop y docker stats |
| 9 | optimizado\_dashboard\_pgadmin.png | Con el límite de CPU: latencias del panel y pg\_stat\_activity |
| 10 | optimizado\_vmstat\_dockerstats.png | Con el límite de CPU: vmstat y docker stats |
| 11 | recuperacion-cargas-detenidas.png | Recuperación: cargas detenidas y kernel interrumpido |
| 12 | recuperacion-2min-monitoreo.png | Recuperación: estado a los 2 minutos |
| 13 | recuperacion-reinicio-kernel.png | Recuperación: memoria tras reiniciar el kernel |
| 14 | recuperacion-limite-retirado.png | Límite de CPU retirado (NanoCpus = 12 000 000 000) |
| 15 | error\_numworkers.png | Error de ejecución del notebook con num\_workers = 2 |
| 16 | modelo\_reducido.png | Ajuste del tamaño del modelo en el notebook |
| 17 | io\_locks\_pgadmin\_locks.png | S6: sesiones en espera de Lock en pg\_stat\_activity |
| 18 | io\_locks\_monitoreo.png | S6: htop, docker stats, vmstat e iostat bajo carga |
| 19 | io\_locks\_pg\_stat\_activity\_terminal.png | S6: salida del muestreo de pg\_stat\_activity y pg\_locks |
| 20 | io\_locks\_conteo\_final.png | S6: conteo final de stress\_events (1 517 000 filas) |
| 21 | mecanismos/captura\_http\_flood.png | HTTP Flood solo: htop, panel y docker stats |
| 22 | mecanismos/captura\_query\_flood.png | Query Flood solo: PostgreSQL activo y panel |
| 23 | mecanismos/captura\_insert\_flood.png | Insert Flood solo: escritura y docker stats |
| 24 | mecanismos/captura\_lock\_contention.png | Lock Contention solo: sesiones en espera y panel |

Las capturas de la Sección G están en `docs/evidencias/miniproyecto/actividad2/mecanismos/`, junto con `vmstat`, `iostat`, `docker stats`, `status` y salidas de PostgreSQL de cada corrida. El PDF entregado incluye un Anexo B con las figuras incrustadas.
