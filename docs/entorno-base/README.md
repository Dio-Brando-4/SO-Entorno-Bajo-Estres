# Entorno de desarrollo con contenedores Docker

Proyecto académico de **Sistemas Operativos** — Universidad del Valle, Sede Tuluá.
Se despliega un entorno completo con Docker Compose que incluye servidor web, API Node.js, PostgreSQL, pgAdmin 4 y Jupyter Lab, además de un **dashboard web para monitorear recursos del sistema operativo**.

**Repositorio:** <https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres>

## Integrantes

| Integrante | Código |
|---|---|
| Johan Benitez Quiñonez | 202569163 |
| Diego Garzón Marín | 202569159 |

## Descripción

El objetivo es construir un entorno controlado y reproducible usando contenedores. La aplicación principal lee métricas del sistema operativo (CPU, memoria, disco y carga promedio), las expone mediante una API REST y las almacena en PostgreSQL. Un dashboard consulta esos datos a través de Nginx y permite guardar muestras históricas.

El entorno demuestra los conceptos vistos en clase:

- Aislamiento de procesos y recursos mediante contenedores.
- Redes bridge definidas por el usuario para comunicación entre servicios.
- Volúmenes para persistencia de datos.
- Variables de entorno para configuración y secretos.
- Exposición de puertos y proxy inverso.
- Orquestación con Docker Compose y healthchecks.

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> W[Nginx<br/>:8080]
    W -->|/api/*| A[Node.js + Express<br/>:3000]
    W -->|/*| S[Frontend estático]
    A -->|SQL| D[(PostgreSQL<br/>:5432)]
    P[pgAdmin 4<br/>:5050] -->|SQL| D
    J[Jupyter Lab<br/>:8888] -->|SQL| D
    A -->|lee /proc, os, statfs| O[Sistema operativo]
```

| Servicio | Imagen / construcción | Puerto host | Función |
|---|---|---|---|
| `web` | `entorno/nginx/Dockerfile` | `8080` | Sirve el dashboard y hace proxy inverso hacia la API |
| `app` | `entorno/node/Dockerfile` | interno `3000` | API REST y muestreo de recursos |
| `db` | `postgres:16-alpine` | interno `5432` | Base de datos y persistencia |
| `pgadmin` | `dpage/pgadmin4` | `5050` | Administración gráfica de PostgreSQL |
| `jupyter` | `jupyter/Dockerfile` | `8888` | Notebooks de análisis |

## Estructura del proyecto

```text
SO-Entorno-Bajo-Estres/
├── docker-compose.yml
├── .env.example
├── .env.demo
├── .gitignore
├── README.md
├── scripts/
│   ├── levantar.sh
│   └── verificar.sh
├── entorno/
│   ├── nginx/
│   │   ├── Dockerfile
│   │   ├── default.conf
│   │   ├── templates/config.js.template
│   │   └── html/{index.html, styles.css, app.js}
│   ├── node/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── src/server.js
│   ├── postgres/init.sql
│   ├── entorno/pgadmin/servers.json
│   └── jupyter/
│       ├── Dockerfile
│       └── notebooks/
│           ├── monitoreo.ipynb
│           └── monitoreo-ubuntu.ipynb
├── miniproyecto/
│   ├── stress/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── src/
│   └── notebooks/
│       └── training_ai_model.ipynb
└── docs/
    ├── GUIA.md
    ├── GUIA.pdf
    ├── entorno-base/
    │   ├── README.md
    │   ├── CONCEPTOS.md
    │   └── DESPLIEGUE-UBUNTU.md
    ├── miniproyecto/
    │   └── MINIPROYECTO.md
    ├── guias/
    │   ├── GUIA-MINIPROYECTO.pdf
    │   └── Mini-proyecto-SO.pdf
    └── evidencias/
        ├── README.md
        ├── arch/
        └── ubuntu/
```

## Requisitos previos

### Arch Linux (entorno usado para el desarrollo)

```bash
sudo pacman -Syu docker docker-compose git curl
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

Cierra sesión y vuelve a entrar para aplicar el grupo `docker`, luego verifica:

```bash
docker --version
docker compose version
git --version
```

### Ubuntu 22.04 / 24.04 (segundo entorno del equipo)

Opción rápida con el script oficial de Docker:

```bash
sudo apt update
sudo apt install -y curl git
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

Cierra sesión y vuelve a entrar, luego verifica:

```bash
docker --version
docker compose version
git --version
```

> Si el script no está disponible o prefieren paquetes del sistema, instalen `docker.io` y el plugin de Compose desde los repositorios de Ubuntu. Lo importante es que exista el comando `docker compose` (con espacio), no solo `docker-compose`.

### Windows + WSL2 (alternativa indicada en la guía)

1. Instalar WSL2 y una distribución Ubuntu:
   ```powershell
   wsl --install -d Ubuntu
   ```
2. Instalar Docker Desktop y activar la integración con WSL2.
3. Dentro de Ubuntu, instalar Git y verificar:
   ```bash
   sudo apt update && sudo apt install -y git curl
   docker --version
   docker compose version
   ```

## Instalación y ejecución

### Opción rápida (recomendada)

```bash
git clone https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
cd SO-Entorno-Bajo-Estres
./scripts/levantar.sh
```

El script crea el archivo `.env` automáticamente si no existe y levanta todos los servicios. **No necesitas editar nada para probar el proyecto.**

### Paso a paso manual

```bash
# 1. Clonar el repositorio
git clone https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
cd SO-Entorno-Bajo-Estres

# 2. Crear el archivo de configuración (solo si no existe)
cp .env.example .env

# 3. Construir y levantar los servicios
docker compose up -d --build

# 4. Verificar el estado
docker compose ps
./scripts/verificar.sh
```

**¿Qué es `.env`?** Es solo un archivo de texto con los puertos y las contraseñas de ejemplo. El proyecto funciona sin cambiarlo. Si quieres personalizarlo, ábrelo con `nano .env`; si no, déjalo tal cual.

### Direcciones de acceso

| Servicio | URL | Credenciales |
|---|---|---|
| Dashboard | <http://localhost:8080> | — |
| pgAdmin 4 | <http://localhost:5050> | `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` del `.env` |
| Jupyter Lab | <http://localhost:8888> | token `JUPYTER_TOKEN` del `.env` |
| PostgreSQL | `localhost` no expuesto | `POSTGRES_USER` / `POSTGRES_PASSWORD` |

> PostgreSQL y la API no se publican directamente al host: solo son accesibles dentro de la red `entorno_net`. Esto reduce la superficie de exposición.

## API REST

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/health` | Estado del proceso Node.js |
| `GET` | `/api/system` | Métricas actuales de CPU, RAM, disco, carga y sistema |
| `GET` | `/api/db/status` | Versión de PostgreSQL y hora del servidor |
| `GET` | `/api/metrics?limit=12` | Últimas muestras almacenadas |
| `POST` | `/api/metrics` | Guarda una muestra nueva de recursos |

Ejemplos:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/system
curl http://localhost:8080/api/db/status
curl -X POST http://localhost:8080/api/metrics
```

## Administración del entorno

```bash
# Ver contenedores en ejecución
docker compose ps

# Ver logs de un servicio
docker compose logs -f app
docker compose logs -f db

# Entrar a un contenedor
docker compose exec app sh
docker compose exec db psql -U monitor_so -d monitoreo_so

# Listar redes y volúmenes
docker network ls
docker volume ls

# Reiniciar un servicio
docker compose restart app

# Detener sin borrar datos
docker compose down

# Detener y borrar también los volúmenes (¡pierde los datos!)
docker compose down -v
```

## Persistencia

PostgreSQL guarda sus datos en el volumen nombrado `entorno_postgres_data` y pgAdmin en `entorno_pgadmin_data`. Para comprobar la persistencia:

```bash
# Guardar varias muestras desde el dashboard
curl -X POST http://localhost:8080/api/metrics

# Borrar los contenedores sin borrar volúmenes
docker compose down

# Volver a levantar
docker compose up -d

# Consultar las muestras: deben seguir ahí
curl "http://localhost:8080/api/metrics?limit=5"
```

Prueba realizada en este proyecto: antes y después de `docker compose down` + `docker compose up -d` se conservaron las **13 muestras** (IDs 1 a 13) de la tabla `metricas`.

## Capturas de pantalla

Evidencias del entorno en ejecución. Las capturas del despliegue en Arch Linux están en `../evidencias/arch/` y las del despliegue en Ubuntu en `../evidencias/ubuntu/`.

### Evidencias del despliegue en Arch Linux

#### Dashboard de monitoreo

![Dashboard con métricas de CPU, memoria y disco](../evidencias/arch/01-dashboard.png)

#### Contenedores en ejecución

![Salida de docker compose ps con los cinco servicios](../evidencias/arch/02-docker-ps.png)

#### pgAdmin conectado a PostgreSQL

![pgAdmin con el servidor y la tabla metricas](../evidencias/arch/03-pgadmin.png)

#### Notebook de análisis ejecutado

![Notebook de Jupyter con la gráfica de métricas](../evidencias/arch/04-jupyter.png)

#### Tabla `metricas` en PostgreSQL

![Consulta SQL sobre la tabla metricas](../evidencias/arch/05-postgres.png)

#### Verificación del entorno

![Salida del script verificar.sh](../evidencias/arch/06-verificacion.png)

### Evidencias del despliegue en Ubuntu

#### Dashboard

![Dashboard en Ubuntu con métricas en tiempo real](../evidencias/ubuntu/01-dashboard.png)

#### Contenedores

![Salida de docker compose ps en Ubuntu](../evidencias/ubuntu/02-docker-ps.png)

#### pgAdmin

![pgAdmin conectado a PostgreSQL en Ubuntu](../evidencias/ubuntu/03-pgadmin.png)

#### Jupyter

![Notebook ejecutado en Ubuntu con la gráfica](../evidencias/ubuntu/04-jupyter.png)

#### PostgreSQL

![Consulta a la tabla metricas en Ubuntu](../evidencias/ubuntu/05-postgres.png)

#### Verificación

![Salida de verificar.sh en Ubuntu](../evidencias/ubuntu/06-verificacion.png)

Notebook ejecutado en Ubuntu: [`../../entorno/jupyter/notebooks/monitoreo-ubuntu.ipynb`](../../entorno/jupyter/notebooks/monitoreo-ubuntu.ipynb)

## Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| `permission denied` al usar Docker | Usuario sin grupo `docker` | `sudo usermod -aG docker $USER` y volver a iniciar sesión |
| `port is already allocated` | Puerto ocupado | Cambia `WEB_PORT`, `PGADMIN_PORT` o `JUPYTER_PORT` en `.env` |
| pgAdmin no conecta a `db` | Credenciales distintas a `servers.json` | Ajusta usuario/BD en `.env` y en `entorno/pgadmin/servers.json` |
| pgAdmin reinicia y dice `does not appear to be a valid email address` | El correo usa un dominio reservado como `.local` | Usa un correo como `diego.garzon@correounivalle.edu.co` en `.env` y recrea pgAdmin |
| La API responde 503 en `/api/db/status` | PostgreSQL aún arrancando | Espera unos segundos y revisa `docker compose logs db` |
| Jupyter pide token y no lo acepta | Token con caracteres especiales | Usa un token alfanumérico simple en `.env` |
| Los cambios del frontend no se ven | Imagen antigua en caché | `docker compose up -d --build web` |
| `init.sql` no se ejecutó | El volumen ya existía | `docker compose down -v` y volver a levantar (borra datos) |

## Buenas prácticas aplicadas

- `.env` fuera del repositorio y `.env.example` como plantilla.
- Contenedor Node ejecutado con usuario sin privilegios.
- Healthchecks para PostgreSQL, API y Nginx.
- `depends_on` con `condition: service_healthy` para respetar el orden de arranque.
- Red bridge propia y puertos internos no expuestos innecesariamente.
- Volúmenes nombrados para persistencia.
- Versiones de imágenes fijadas en lo posible (`postgres:16-alpine`, `nginx:1.27-alpine`, `node:20-alpine`).

## Publicación en GitHub

```bash
git init
git add .
git commit -m "Entorno de contenedores con dashboard de monitoreo"
git branch -M main
git remote add origin https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
git push -u origin main
```

Antes de publicar, verifica que `.env` **no** aparezca en `git status`.

## Documentación adicional

La guía técnica paso a paso, con explicaciones y salidas esperadas, está en [`../GUIA.md`](../GUIA.md). También está disponible en PDF para entregar: [`../GUIA.pdf`](../GUIA.pdf).

Si vienes de procesos e hilos en Linux y Docker es nuevo para ti, empieza por [`CONCEPTOS.md`](CONCEPTOS.md): explica contenedores desde namespaces, cgroups, imágenes y volúmenes, e incluye un guion para presentar el proyecto.

El despliegue verificado en Ubuntu 22.04/24.04, las credenciales por defecto y la lista de capturas de evidencia están en [`DESPLIEGUE-UBUNTU.md`](DESPLIEGUE-UBUNTU.md).

## Checklist de entrega

- [ ] Repositorio público en GitHub.
- [ ] `.env.example` incluido y `.env` ignorado.
- [ ] Los 5 servicios levantan con `docker compose up -d --build`.
- [ ] Dashboard accesible en `http://localhost:8080`.
- [ ] pgAdmin accesible y conectado a PostgreSQL.
- [ ] Jupyter Lab accesible y notebook ejecutado.
- [ ] Persistencia comprobada con `docker compose down` y `up`.
- [ ] Capturas agregadas en `../evidencias/arch/`.
- [ ] README con descripción, arquitectura, requisitos, instalación y comandos.
- [ ] Guía técnica incluida.
