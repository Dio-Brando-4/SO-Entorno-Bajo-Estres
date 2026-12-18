# Guía técnica: entorno de desarrollo con contenedores

**Universidad del Valle — Sede Tuluá**
**Ingeniería de Sistemas — Sistemas Operativos 2026-2**

Esta guía explica, paso a paso, cómo construir el entorno con Docker Compose y por qué se toma cada decisión. Al finalizar deben estar funcionando cinco servicios: Nginx, Node.js, PostgreSQL, pgAdmin 4 y Jupyter Lab, más un dashboard de monitoreo de recursos.

---

## 1. Objetivo

Construir un entorno reproducible que permita:

1. Demostrar el aislamiento y la comunicación entre contenedores.
2. Persistir información en PostgreSQL.
3. Monitorear recursos del sistema operativo desde una aplicación web.
4. Administrar la base de datos con pgAdmin y analizarla con Jupyter.
5. Documentar todo el proceso en un repositorio GitHub.

### ¿Qué es un contenedor?

Un contenedor es un proceso aislado que comparte el kernel del sistema operativo anfitrión, pero tiene su propio sistema de archivos, red y límites de recursos. Es más liviano que una máquina virtual porque no incluye un sistema operativo completo.

### ¿Qué aporta Docker?

Docker es la plataforma que permite construir **imágenes** (plantillas de solo lectura), ejecutarlas como **contenedores** y distribuirlas mediante registros como Docker Hub.

### ¿Qué aporta Docker Compose?

Docker Compose describe varios contenedores, sus redes, volúmenes y dependencias en un solo archivo YAML. Con un comando se levanta todo el entorno de forma ordenada.

---

## 2. Arquitectura del entorno

```text
Navegador
   │
   ├── http://localhost:8080  ──►  Nginx (web)
   │                                   ├── /        → frontend estático
   │                                   └── /api/*   → Node.js (app:3000)
   │                                                        │
   │                                                        └── SQL → PostgreSQL (db:5432)
   │
   ├── http://localhost:5050  ──►  pgAdmin 4  ── SQL ──► PostgreSQL
   └── http://localhost:8888  ──►  Jupyter Lab ─ SQL ──► PostgreSQL
```

Todos los servicios están conectados a la red bridge `entorno_net`. PostgreSQL y la API no se publican al host: se accede a ellos a través de Nginx o desde los otros contenedores.

| Servicio | Puerto en el host | Acceso |
|---|---|---|
| Nginx / dashboard | `8080` | Público |
| Node.js API | No publicado | Solo red interna |
| PostgreSQL | No publicado | Solo red interna |
| pgAdmin 4 | `5050` | Público |
| Jupyter Lab | `8888` | Público |

---

## 3. Requisitos previos

### 3.1 Arch Linux

```bash
sudo pacman -Syu docker docker-compose git curl
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

**Qué hace:** instala Docker, el plugin de Compose, Git y curl; habilita el servicio para que arranque con el sistema; agrega el usuario al grupo `docker` para no usar `sudo` en cada comando.

**Por qué:** el daemon de Docker debe estar corriendo y el usuario necesita permisos sobre el socket.

**Resultado esperado:** después de cerrar y volver a iniciar sesión,

```bash
docker --version
# Docker version 27.x.x, build ...

docker compose version
# Docker Compose version v2.x.x

git --version
# git version 2.x.x
```

**Verificación:** si `docker ps` funciona sin `sudo`, los permisos quedaron bien.

### 3.2 Ubuntu 22.04 / 24.04

```bash
sudo apt update
sudo apt install -y curl git
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

**Qué hace:** instala Docker Engine y el plugin de Compose con el script oficial; habilita el servicio y da permisos al usuario.

**Por qué:** es la forma más rápida de tener `docker` y `docker compose` en Ubuntu sin configurar manualmente el repositorio.

**Resultado esperado:** después de cerrar y volver a iniciar sesión,

```bash
docker --version
docker compose version
```

Deben responder con una versión de Docker y de Compose v2.

**Verificación:** `docker ps` debe funcionar sin `sudo`.

### 3.3 Windows + WSL2

1. En PowerShell (como administrador):

   ```powershell
   wsl --install -d Ubuntu
   ```

2. Instalar Docker Desktop y activar **Settings → Resources → WSL Integration → Ubuntu**.
3. Dentro de Ubuntu:

   ```bash
   sudo apt update && sudo apt install -y git curl
   docker --version
   docker compose version
   ```

---

## 4. Estructura del proyecto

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

`entorno/` agrupa los servicios base y `miniproyecto/` concentra el trabajo de estrés. `docs/` reúne guías y evidencias en un solo lugar.

---

## 5. Configuración inicial

### 5.1 El archivo `.env` (opcional)

Si usas el script `./scripts/levantar.sh`, el archivo se crea automáticamente. Si haces el paso manual:

```bash
cp .env.example .env
```

**¿Qué es?** Un archivo de texto con los puertos y las contraseñas de ejemplo. Docker Compose lo lee para configurar los servicios.

**No necesitas editarlo para probar el proyecto.** Si quieres cambiar puertos o contraseñas, puedes abrirlo con `nano .env`; si no, déjalo tal cual.

**Importante:** `.env` está en `.gitignore`. Nunca se sube a GitHub; solo se publica `.env.example`.

### 5.2 Coincidencia con pgAdmin

`entorno/pgadmin/servers.json` registra automáticamente el servidor con:

```json
"Host": "db",
"Port": 5432,
"MaintenanceDB": "monitoreo",
"Username": "monitor"
```

Si cambias `POSTGRES_DB` o `POSTGRES_USER` en `.env`, actualiza también `servers.json`. La contraseña no se guarda en el archivo: pgAdmin la pedirá al conectar.

---

## 6. Construcción de las imágenes

### 6.1 Nginx (`entorno/nginx/Dockerfile`)

```dockerfile
FROM nginx:1.27-alpine
COPY default.conf /etc/nginx/conf.d/default.conf
COPY html/ /usr/share/nginx/html/
EXPOSE 80
```

**Qué hace:** parte de una imagen oficial liviana, reemplaza la configuración del sitio y copia el frontend.

**Por qué:** Nginx sirve archivos estáticos con muy bajo consumo y actúa como proxy inverso hacia Node.js.

**Resultado esperado:** la imagen `entorno-contenedores-web` se construye sin errores.

### 6.2 Node.js (`entorno/node/Dockerfile`)

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app
EXPOSE 3000
CMD ["node", "src/server.js"]
```

**Qué hace:** instala dependencias, copia el código y ejecuta el proceso con un usuario sin privilegios.

**Por qué:** `COPY package*.json` incluye también `package-lock.json`, lo que permite reutilizar la capa de dependencias y usar `npm ci` para instalar exactamente las versiones probadas. No ejecutar como `root` reduce el impacto de una vulnerabilidad.

**Verificación:** al arrancar, `docker compose logs app` debe mostrar:

```text
[monitor] API escuchando en http://0.0.0.0:3000
```

### 6.3 PostgreSQL (`entorno/postgres/init.sql`)

Al crear el volumen por primera vez, PostgreSQL ejecuta los scripts de `/docker-entrypoint-initdb.d/`. El script crea:

- La tabla `metricas` (CPU, memoria, disco, carga, host, fecha).
- Un índice por fecha.
- La vista `resumen_metricas` con promedios.

**Por qué:** la aplicación necesita una estructura estable antes de insertar datos.

**Verificación:**

```bash
docker compose exec db psql -U monitor_so -d monitoreo_so -c "\d metricas"
```

### 6.4 pgAdmin 4

Se usa la imagen oficial `dpage/pgadmin4:9.19.0`. El archivo `servers.json` se monta en `/pgadmin4/servers.json` para registrar el servidor automáticamente.

**Por qué:** evita configurar la conexión manualmente cada vez que se recrea el contenedor.

### 6.5 Jupyter Lab

El `Dockerfile` parte de `quay.io/jupyter/scipy-notebook:2026-11-30` e instala `psycopg2-binary` para consultar PostgreSQL desde los notebooks. Se usa una etiqueta con fecha en lugar de `latest` para que la imagen base sea reproducible.

**Por qué:** scipy-notebook ya incluye pandas y matplotlib, necesarios para el análisis.

---

## 7. El archivo `docker-compose.yml`

Puntos clave:

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./entorno/postgres/init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
```

### 7.1 Red

```yaml
networks:
  entorno_net:
    name: entorno_net
    driver: bridge
```

**Qué hace:** crea una red aislada donde los contenedores se resuelven por nombre (`db`, `app`, `web`).

**Por qué:** `app` se conecta a `db:5432` sin conocer la IP; Docker resuelve el nombre mediante DNS interno.

### 7.2 Volúmenes

```yaml
volumes:
  postgres_data:
    name: entorno_postgres_data
  pgadmin_data:
    name: entorno_pgadmin_data
```

**Qué hace:** conserva los datos fuera del ciclo de vida del contenedor.

**Por qué:** si se elimina el contenedor de PostgreSQL, los datos siguen en el volumen. Solo `docker compose down -v` los borra.

### 7.3 Variables de entorno

La API recibe `PG_HOST=db`, `PG_USER`, `PG_PASSWORD` y `PG_DATABASE`. El contenedor no necesita saber la IP de PostgreSQL: usa el nombre del servicio.

### 7.4 Dependencias y healthchecks

```yaml
depends_on:
  db:
    condition: service_healthy
```

**Qué hace:** espera a que PostgreSQL responda a `pg_isready` antes de arrancar la API. Nginx espera a que la API esté saludable.

**Por qué:** evita errores de conexión durante el arranque.

### 7.5 Puertos

```yaml
ports:
  - "${WEB_PORT:-8080}:80"
```

Formato `host:contenedor`. Solo se publican Nginx, pgAdmin y Jupyter. PostgreSQL y la API quedan internos.

### 7.6 Enlaces del dashboard

El servicio `web` recibe `PGADMIN_PORT` y `JUPYTER_PORT` como variables de entorno. Al arrancar, Nginx genera `/usr/share/nginx/html/config.js` a partir de `entorno/nginx/templates/config.js.template` usando `envsubst`. El frontend lee ese archivo y construye los botones con los puertos configurados:

```yaml
environment:
  PGADMIN_PORT: ${PGADMIN_PORT:-5050}
  JUPYTER_PORT: ${JUPYTER_PORT:-8888}
  NGINX_ENVSUBST_OUTPUT_DIR: /usr/share/nginx/html
```

Así, si cambias los puertos en `.env`, los enlaces del dashboard siguen apuntando a los valores correctos.

---

## 8. Levantar el entorno

```bash
docker compose up -d --build
```

**Qué hace:**

- `up`: crea y arranca los servicios.
- `-d`: los deja en segundo plano.
- `--build`: reconstruye las imágenes locales (Nginx, Node, Jupyter).

**Resultado esperado:**

```text
[+] Running 6/6
 ✔ Network entorno_net       Created
 ✔ Volume entorno_postgres_data  Created
 ✔ Container entorno_db      Healthy
 ✔ Container entorno_app     Started
 ✔ Container entorno_web     Started
 ✔ Container entorno_pgadmin Started
 ✔ Container entorno_jupyter Started
```

**Verificación:**

```bash
docker compose ps
```

Deben aparecer los cinco servicios. `db`, `app` y `web` muestran `(healthy)`.

Si algo falla:

```bash
docker compose logs --tail=50
docker compose logs --tail=50 app
```

---

## 9. Verificación servicio por servicio

### 9.1 Nginx y dashboard

```bash
curl -i http://localhost:8080/healthz
```

Salida esperada:

```text
HTTP/1.1 200 OK
ok
```

Abrir <http://localhost:8080> en el navegador. Debe verse el dashboard con las tarjetas de CPU, RAM, disco, carga, uptime y contenedor.

**Qué se está verificando:** que Nginx sirve el frontend y que el proxy hacia `/api/` funciona.

### 9.2 API Node.js

```bash
curl http://localhost:8080/api/health
```

Salida esperada:

```json
{"status":"ok","service":"monitor-entorno","uptime":12.3,"timestamp":"2026-..."}
```

```bash
curl http://localhost:8080/api/system
```

Debe devolver un JSON con `cpu`, `memory`, `disk`, `loadavg`, `hostname`, etc.

**Por qué a través de Nginx:** demuestra que el proxy inverso está bien configurado. También se puede probar desde dentro de la red:

```bash
docker compose exec web wget -qO- http://app:3000/api/health
```

### 9.3 PostgreSQL

```bash
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT version();"
docker compose exec db psql -U monitor_so -d monitoreo_so -c "\dt"
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT COUNT(*) FROM metricas;"
```

**Resultado esperado:** la versión de PostgreSQL, la tabla `metricas`, la vista `resumen_metricas` y un conteo que aumenta con el tiempo.

**Verificación desde la API:**

```bash
curl http://localhost:8080/api/db/status
```

### 9.4 pgAdmin 4

1. Abrir <http://localhost:5050>.
2. Iniciar sesión con `PGADMIN_EMAIL` y `PGADMIN_PASSWORD`.
3. En el panel izquierdo debe aparecer **PostgreSQL - Entorno contenedores**.
4. Al conectarse, ingresar la contraseña de `POSTGRES_PASSWORD`.
5. Ejecutar:

   ```sql
   SELECT * FROM metricas ORDER BY id DESC LIMIT 10;
   ```

**Qué se verifica:** conectividad entre el contenedor pgAdmin y el contenedor `db` usando el nombre del servicio.

### 9.5 Jupyter Lab

1. Abrir <http://localhost:8888>.
2. Ingresar el token `JUPYTER_TOKEN`.
3. Abrir `work/monitoreo.ipynb`.
4. Ejecutar todas las celdas.

**Resultado esperado:** tabla con las últimas muestras, promedios y una gráfica de CPU, RAM y disco.

Si el notebook no encuentra `psycopg2`, reconstruir la imagen:

```bash
docker compose build jupyter
docker compose up -d jupyter
```

---

## 10. Cómo funciona el dashboard

El backend (`entorno/node/src/server.js`) hace tres cosas:

1. **CPU:** lee `/proc/stat` cada 2 segundos y calcula la variación entre la suma de tiempos ocupados y el total.
2. **Memoria:** usa `os.totalmem()` y `os.freemem()`.
3. **Disco:** usa `fs.promises.statfs('/')` para obtener bloques totales y disponibles.

El frontend (`entorno/nginx/html/app.js`) consulta `/api/system` cada 3 segundos, actualiza las barras y envía una muestra a `/api/metrics` cada 30 segundos.

> **Nota pedagógica:** en Docker los contenedores comparten el kernel. `os.totalmem()` refleja la memoria del host, no un límite aislado del contenedor. Algo similar ocurre con `statfs('/')`: mide el sistema de archivos del contenedor (overlay), que se apoya en el disco del host; no es una cuota por contenedor. Para leer límites de cgroup se usaría `/sys/fs/cgroup/memory.max` en cgroups v2. Esta distinción es importante para interpretar las métricas.

---

## 11. Administración del entorno

```bash
# Iniciar el servicio de Docker si no está corriendo
sudo systemctl start docker

# Ver todos los contenedores del host
docker ps

# Estado de este proyecto
docker compose ps

# Logs en vivo
docker compose logs -f app
docker compose logs -f db

# Entrar a un contenedor
docker compose exec app sh
docker compose exec db sh

# Equivalentes con Docker "puro" usando el nombre del contenedor
docker logs -f entorno_app
docker exec -it entorno_app sh
docker exec -it entorno_db psql -U monitor_so -d monitoreo_so

# Redes y volúmenes
docker network ls
docker volume ls
docker network inspect entorno_net

# Reiniciar un servicio
docker compose restart app

# Detener todo sin borrar datos
docker compose down

# Detener y borrar volúmenes (destructivo)
docker compose down -v
```

### Prueba de conectividad entre servicios

```bash
docker compose exec app wget -qO- http://db:5432 || true
docker compose exec web wget -qO- http://app:3000/api/health
docker compose exec jupyter python -c "import socket; print(socket.gethostbyname('db'))"
```

La última debe imprimir una IP interna, lo que demuestra la resolución DNS de Docker.

---

## 12. Prueba de persistencia

```bash
# 1. Generar muestras
for i in 1 2 3; do curl -s -X POST http://localhost:8080/api/metrics; echo; done

# 2. Ver el conteo
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT COUNT(*) FROM metricas;"

# 3. Eliminar contenedores conservando volúmenes
docker compose down

# 4. Volver a levantar
docker compose up -d

# 5. Verificar que el conteo se mantiene
docker compose exec db psql -U monitor_so -d monitoreo_so -c "SELECT COUNT(*) FROM metricas;"
```

**Qué demuestra:** que el volumen `entorno_postgres_data` conserva la información aunque los contenedores se destruyan.

---

## 13. Publicación en GitHub

1. Crear en GitHub un repositorio **vacío** (público, sin README ni `.gitignore`) y copiar su URL.
2. Inicializar el repositorio local:

   ```bash
   git init
   git add .
   git status          # confirmar que .env NO aparece
   git commit -m "Entorno de contenedores con dashboard de monitoreo"
   git branch -M main
   ```

3. Conectar el remoto por HTTPS o por SSH:

   ```bash
   # HTTPS
   git remote add origin https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git

   # SSH (alternativa)
   git remote add origin git@github.com:Dio-Brando-4/SO-Entorno-Bajo-Estres.git
   ssh -T git@github.com
   git remote -v
   ```

4. Subir la rama principal:

   ```bash
   git push -u origin main
   ```

Con HTTPS, GitHub no acepta la contraseña de la cuenta: se usa un **token de acceso personal** como contraseña. Con SSH se requiere una llave registrada en GitHub.

Buenas prácticas:

- README con descripción, arquitectura, requisitos, instalación, comandos y capturas.
- Commits con mensajes claros.
- No subir `.env`, `node_modules` ni archivos temporales.
- Incluir la guía técnica y las evidencias en `docs/`.

---

## 14. Errores comunes y solución

### `Cannot connect to the Docker daemon`

**Causa:** el servicio no está corriendo.
**Solución:**

```bash
sudo systemctl start docker
sudo systemctl enable docker
```

### `permission denied while trying to connect to the Docker daemon socket`

**Causa:** el usuario no pertenece al grupo `docker`.
**Solución:**

```bash
sudo usermod -aG docker "$USER"
newgrp docker
```

Si persiste, cerrar sesión y volver a entrar.

### `Bind for 0.0.0.0:8080 failed: port is already allocated`

**Causa:** otro proceso usa el puerto.
**Solución:** cambiar `WEB_PORT`, `PGADMIN_PORT` o `JUPYTER_PORT` en `.env` y reiniciar.

```bash
ss -tulpn | grep :8080
```

### `password authentication failed for user "monitor"`

**Causa:** se cambió `POSTGRES_PASSWORD` después de crear el volumen; PostgreSQL conserva la contraseña inicial.
**Solución:** volver a crear el volumen (destructivo) o usar la contraseña original.

```bash
docker compose down -v
docker compose up -d
```

### `database "monitoreo" does not exist`

**Causa:** el volumen se inicializó con otro `POSTGRES_DB`.
**Solución:** ajustar `.env` o recrear el volumen con `down -v`.

### pgAdmin muestra el servidor pero no conecta

**Causa:** `servers.json` no coincide con `.env`.
**Solución:** alinear `Host`, `Port`, `MaintenanceDB` y `Username`, luego:

```bash
docker compose restart pgadmin
```

### Jupyter rechaza el token

**Causa:** token con caracteres especiales o espacio.
**Solución:** usar un token alfanumérico simple y recrear:

```bash
docker compose up -d --force-recreate jupyter
```

### Jupyter no puede guardar el notebook

**Causa:** el contenedor ejecuta los cuadernos como UID 1000 y los archivos de `entorno/jupyter/notebooks` pertenecen a otro UID.
**Solución:** dar permisos de escritura al directorio compartido y reiniciar el servicio:

```bash
chmod -R a+rwX entorno/jupyter/notebooks
docker compose restart jupyter
```

### Los cambios en el frontend no aparecen

**Causa:** Nginx sirve una imagen construida previamente.
**Solución:**

```bash
docker compose up -d --build web
```

---

## 15. Buenas prácticas aplicadas

- Contraseñas en `.env`, fuera del control de versiones.
- Contenedor Node sin privilegios.
- Healthchecks y orden de arranque con `depends_on`.
- Red dedicada y puertos internos no expuestos.
- Volúmenes nombrados para persistencia.
- Imágenes oficiales y versiones fijadas cuando es posible.
- Documentación reproducible: cualquier persona puede clonar y ejecutar.

---

## 16. Checklist final

- [x] Docker y Docker Compose funcionan sin `sudo`.
- [x] `.env` creado a partir de `.env.example`.
- [x] `docker compose up -d --build` termina sin errores.
- [x] `docker compose ps` muestra los cinco servicios.
- [x] `http://localhost:8080` muestra el dashboard.
- [x] `http://localhost:5050` permite conectarse a PostgreSQL.
- [x] `http://localhost:8888` permite ejecutar el notebook.
- [x] La tabla `metricas` recibe registros.
- [x] La persistencia se comprobó con `down` y `up`.
- [x] Las capturas están en `docs/evidencias/`.
- [x] El repositorio está publicado en GitHub.
- [x] El README y esta guía están incluidos.
