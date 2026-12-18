# Despliegue y evidencias en Ubuntu

Procedimiento verificado en **Ubuntu 22.04 / 24.04** para desplegar el entorno y recoger
las capturas de evidencia. Complementa la guía general en [`GUIA.md`](../GUIA.md).

---

## 1. Requisitos

Docker y Docker Compose deben funcionar **sin `sudo`**:

```bash
docker run --rm hello-world
docker --version
docker compose version
```

Si aparece `permission denied ... /var/run/docker.sock`, agrega el usuario al grupo `docker`:

```bash
sudo usermod -aG docker "$USER"
newgrp docker
```

Cierra sesión y vuelve a entrar para que el cambio quede en todo el sistema.

---

## 2. Puesta en marcha

```bash
git clone https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
cd SO-Entorno-Bajo-Estres
cp .env.example .env      # si aún no existe
docker compose up -d --build
docker compose ps
```

Si Jupyter Lab no permite guardar cambios en el notebook, ajusta los permisos del directorio
compartido (el contenedor ejecuta los cuadernos como UID 1000) y reinicia el servicio:

```bash
chmod -R a+rwX entorno/jupyter/notebooks
docker compose restart jupyter
```

El primer arranque tarda varios minutos porque descarga las imágenes de PostgreSQL,
Nginx, Node y Jupyter/Scipy.

Basta con que `db`, `app` y `web` figuren como `healthy`; `pgadmin` y `jupyter`
no tienen healthcheck.

Para generar datos de prueba:

```bash
for i in 1 2 3 4 5; do curl -s -X POST http://localhost:8080/api/metrics; echo; sleep 1; done
curl "http://localhost:8080/api/metrics?limit=5"
```

También se puede usar el script de arranque:

```bash
./scripts/levantar.sh
```

---

## 3. Direcciones y credenciales

| Servicio | URL | Credenciales |
|---|---|---|
| Dashboard | <http://localhost:8080> | — |
| pgAdmin 4 | <http://localhost:5050> | `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` del `.env` |
| Jupyter Lab | <http://localhost:8888/lab> | token `JUPYTER_TOKEN` del `.env` |
| PostgreSQL | no expuesto al host | `POSTGRES_USER` / `POSTGRES_PASSWORD` |

Con el `.env.example` por defecto:

- pgAdmin: `diego.garzon@correounivalle.edu.co` / `so-lab-2026`
- Jupyter: `http://localhost:8888/lab?token=so-lab-jupyter-2026`
- PostgreSQL: usuario `monitor_so`, base `monitoreo_so`

---

## 4. Capturas de evidencia

Guardar en `docs/evidencias/ubuntu/` con estos nombres:

| Archivo | Dónde | Qué debe mostrar |
|---|---|---|
| `01-dashboard.png` | <http://localhost:8080> | CPU, RAM, disco, carga y base de datos conectada |
| `02-docker-ps.png` | Terminal | `docker compose ps` con los cinco servicios |
| `03-pgadmin.png` | <http://localhost:5050> | Servidor conectado y tabla `metricas` visible |
| `04-jupyter.png` | <http://localhost:8888> | Notebook `monitoreo.ipynb` ejecutado con la gráfica |
| `05-postgres.png` | pgAdmin o terminal | Consulta a `metricas` con varias filas |
| `06-verificacion.png` | Terminal | Salida de `./scripts/verificar.sh` |

### 4.1 Dashboard

Abrir <http://localhost:8080>, guardar una muestra y esperar a que se actualicen las
tarjetas. Capturar la ventana completa del navegador.

### 4.2 Contenedores

En una terminal maximizada:

```bash
docker --version
docker compose version
docker compose ps
```

### 4.3 pgAdmin

1. Iniciar sesión en <http://localhost:5050>.
2. Abrir **Servers → PostgreSQL - Entorno contenedores → Databases → monitoreo → Schemas → public → Tables**.
3. Si pide la contraseña del servidor, usar `POSTGRES_PASSWORD`.
4. Capturar el servidor conectado y la tabla `metricas`.

### 4.4 Jupyter

1. Abrir <http://localhost:8888/lab?token=JUPYTER_TOKEN>.
2. Entrar a `monitoreo.ipynb` y ejecutar **Run → Run All Cells**.
3. Capturar la tabla y la gráfica resultantes.

### 4.5 PostgreSQL

Desde pgAdmin, clic derecho en `monitoreo` → **Query Tool**:

```sql
SELECT id, creado_en, cpu_pct, memoria_pct, disco_pct, carga_1m, host
FROM metricas
ORDER BY id DESC
LIMIT 10;
```

O desde la terminal:

```bash
docker compose exec db psql -U monitor_so -d monitoreo_so -c \
  "SELECT id, creado_en, cpu_pct, memoria_pct, disco_pct, carga_1m FROM metricas ORDER BY id DESC LIMIT 10;"
```

### 4.6 Verificación

```bash
./scripts/verificar.sh
```

Muestra versiones, estado de los contenedores, endpoints de salud, estado de PostgreSQL
y códigos HTTP de los servicios web.

> El script lee `WEB_PORT`, `PGADMIN_PORT` y `JUPYTER_PORT` desde `.env` si existe.

---

## 5. Persistencia (evidencia opcional)

```bash
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT COUNT(*) FROM metricas;"
docker compose down
docker compose up -d
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT COUNT(*) FROM metricas;"
```

El conteo debe mantenerse: el volumen `entorno_postgres_data` conserva los datos.

---

## 6. Cómo capturar en Ubuntu

- Pantalla completa: `Impr Pant`.
- Ventana activa: `Alt + Impr Pant`.
- Selección: `Shift + Impr Pant`.
- Las imágenes quedan en `~/Imágenes/Capturas de pantalla/`.

Para anotar o recortar:

```bash
sudo apt install -y flameshot
flameshot gui
```

En Firefox, `Ctrl + Shift + S` permite guardar la captura directamente en `docs/evidencias/ubuntu/`.

Recomendaciones: maximizar la ventana, usar fuente grande en la terminal, conservar el
prompt y las rutas, y guardar en PNG para que el texto se lea nítido.

---

## 7. Problemas comunes

| Síntoma | Solución |
|---|---|
| `permission denied` con Docker | `sudo usermod -aG docker "$USER"` y reiniciar sesión |
| `port is already allocated` | Cambiar `WEB_PORT`, `PGADMIN_PORT` o `JUPYTER_PORT` en `.env` |
| `Cannot connect to the Docker daemon` | `sudo systemctl start docker` |
| `/api/db/status` responde 503 | PostgreSQL aún arranca: `docker compose logs db` |
| pgAdmin no conecta | Alinear usuario/BD de `.env` con `entorno/pgadmin/servers.json` |
| Jupyter no puede guardar el notebook | `chmod -R a+rwX entorno/jupyter/notebooks` y `docker compose restart jupyter` |
| `init.sql` no se ejecutó | El volumen ya existía: `docker compose down -v` y levantar de nuevo |

---

## 8. Apagado

```bash
docker compose down      # conserva los datos
docker compose down -v   # elimina también los volúmenes (destructivo)
```
