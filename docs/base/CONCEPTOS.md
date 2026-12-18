# Docker explicado desde Linux: de procesos e hilos a contenedores

Esta guía es para entender el proyecto desde lo que ya vieron en clase: procesos, hilos, `/proc`, permisos y servicios en Linux. No necesitas aprenderte todos los comandos de Docker para defender el trabajo.

---

## 1. Lo que ya saben

En Linux:

- Un **programa** es un archivo en disco (por ejemplo, `/usr/bin/nginx`).
- Un **proceso** es ese programa ejecutándose, con un PID, memoria, archivos abiertos y permisos.
- Un **hilo** es una unidad de ejecución dentro de un proceso; comparte memoria con los demás hilos.
- El kernel administra procesos, memoria, red, discos y permisos.
- `/proc` expone información del sistema y de cada proceso.
- Un **servicio** es un proceso que queda corriendo en segundo plano (por ejemplo, `nginx` o `postgresql`).

Todo eso sigue existiendo dentro de Docker.

---

## 2. La idea central: un contenedor es un proceso aislado

Un **contenedor** no es una máquina virtual. Es un proceso de Linux (o un grupo de procesos) al que el kernel le da una vista aislada del sistema:

- **Namespaces:** hacen que el proceso vea su propia red, sus propios PIDs, su propio sistema de archivos, su propio hostname.
- **Cgroups:** limitan cuánta CPU y memoria puede usar.
- **Capabilities / usuarios:** limitan qué privilegios tiene.

La frase para recordar:

> **Un contenedor es un proceso de Linux con namespaces y cgroups, empaquetado con su propio sistema de archivos.**

Eso conecta directamente con lo que vieron: Docker no inventa un sistema operativo nuevo; usa el mismo kernel de Linux.

---

## 3. Imagen vs contenedor

| Concepto | Analogía | Qué es |
|---|---|---|
| **Imagen** | Un programa instalado en disco | Plantilla de solo lectura con el sistema de archivos y la configuración |
| **Contenedor** | Un proceso ejecutándose | Instancia de una imagen, con su propio PID, red y cambios |
| **Dockerfile** | Una receta | Instrucciones para construir una imagen |
| **Docker Compose** | Un script de arranque | Define y levanta varios contenedores relacionados |

Si borras el contenedor, la imagen sigue existiendo. Si borras la imagen, puedes reconstruirla con el Dockerfile.

---

## 4. Los cinco servicios del proyecto

Cada servicio es un contenedor independiente. Cada uno tiene una responsabilidad:

| Servicio | Qué proceso corre | Para qué |
|---|---|---|
| **Nginx** | Servidor web | Recibe las peticiones HTTP, sirve el dashboard y las reenvía a Node |
| **Node.js** | Aplicación Express | API que lee recursos del sistema y consulta PostgreSQL |
| **PostgreSQL** | Base de datos | Guarda las muestras de CPU, RAM y disco |
| **pgAdmin 4** | Aplicación web | Interfaz gráfica para administrar PostgreSQL |
| **Jupyter Lab** | Servidor de notebooks | Permite analizar los datos con Python |

**¿Por qué separarlos?** Porque cada uno tiene dependencias distintas y puede fallar por separado. Si Node se cae, la base de datos sigue viva. Si actualizas PostgreSQL, no tienes que reconstruir Nginx.

---

## 5. Cómo se comunican

Docker Compose crea una red virtual llamada `entorno_net`. Dentro de esa red, los contenedores se encuentran por **nombre del servicio**:

```text
Node se conecta a:   db:5432
Nginx se conecta a:  app:3000
pgAdmin se conecta a: db:5432
Jupyter se conecta a: db:5432
```

Es parecido a tener varios computadores en una misma red local, pero esos “computadores” son contenedores.

**Puertos:** `8080:80` significa “el puerto 8080 de tu máquina se conecta al puerto 80 del contenedor”. El puerto 80 es donde Nginx escucha dentro del contenedor.

**¿Por qué PostgreSQL no se publica?** Porque no necesitas acceder a él desde el navegador; solo desde otros contenedores. Exponerlo sería un riesgo innecesario.

---

## 6. Volúmenes: por qué los datos sobreviven

Un contenedor puede borrarse y recrearse muchas veces. Si PostgreSQL guardara los datos solo dentro del contenedor, se perderían.

Un **volumen** es un almacenamiento que vive fuera del contenedor:

```text
entorno_postgres_data  →  /var/lib/postgresql/data
```

Cuando haces `docker compose down`, el contenedor desaparece, pero el volumen sigue. Cuando haces `docker compose up`, PostgreSQL vuelve a encontrar sus datos.

Solo `docker compose down -v` borra los volúmenes.

---

## 7. Traducción de comandos Linux a Docker

| Linux | Docker | Qué hace |
|---|---|---|
| `ps aux` | `docker ps` | Ver procesos/contenedores corriendo |
| `tail -f archivo.log` | `docker logs -f app` | Ver la salida de un contenedor |
| `ssh servidor` | `docker exec -it app sh` | Entrar a un contenedor |
| `ip addr` | `docker network ls` | Ver redes |
| `mount` / `df` | `docker volume ls` | Ver volúmenes |
| `systemctl start servicio` | `docker compose up -d` | Arrancar el entorno |
| `systemctl stop servicio` | `docker compose down` | Detener el entorno |

Los contenedores escriben sus logs en la salida estándar (`stdout`/`stderr`), por eso `docker logs` es equivalente a leer el log del proceso.

---

## 8. Qué hace exactamente la app de monitoreo

La API en Node.js hace lo mismo que harías en una práctica de Linux:

1. **CPU:** lee `/proc/stat` y calcula la diferencia de tiempo ocupado vs. tiempo total.
2. **Memoria:** usa `os.totalmem()` y `os.freemem()`.
3. **Disco:** usa `statfs('/')`.
4. **Carga:** usa `os.loadavg()`.
5. Guarda una muestra en PostgreSQL cada 30 segundos.

El dashboard solo muestra esos datos con barras y tablas. No hay magia: es lectura de `/proc` y llamadas al sistema, igual que en clase.

---

## 9. El flujo completo en una frase

> El navegador pide el dashboard a Nginx; Nginx sirve el HTML y reenvía `/api/*` a Node; Node lee `/proc`, calcula las métricas y las guarda en PostgreSQL; pgAdmin y Jupyter se conectan a la misma base de datos; los datos persisten en un volumen de Docker.

---

## 10. Cómo explicar el proyecto en 5 minutos

Puedes usar este guion:

1. **Problema:** necesitamos un entorno reproducible para una aplicación web y una base de datos.
2. **Solución:** Docker Compose con cinco servicios aislados.
3. **Contenedor:** proceso de Linux con namespaces y cgroups, no una máquina virtual.
4. **Servicios:** Nginx (entrada), Node (lógica), PostgreSQL (datos), pgAdmin (administración) y Jupyter (análisis).
5. **Comunicación:** red bridge propia; los servicios se resuelven por nombre (`db`, `app`).
6. **Persistencia:** volumen `entorno_postgres_data`.
7. **Monitoreo:** Node lee `/proc/stat`, memoria y disco, y el dashboard lo muestra.
8. **Demostración:** `docker compose up -d --build`, abrir el dashboard, guardar muestras, mostrar pgAdmin y Jupyter.
9. **Cierre:** un solo comando levanta todo el entorno; cualquiera puede reproducirlo.

---

## 11. Preguntas que podría hacer el profesor

| Pregunta | Respuesta corta |
|---|---|
| ¿Un contenedor es una máquina virtual? | No. Comparte el kernel; es un proceso aislado con namespaces y cgroups. |
| ¿Diferencia entre imagen y contenedor? | La imagen es la plantilla; el contenedor es la instancia en ejecución. |
| ¿Qué pasa si borro un contenedor? | Se pierde lo que esté fuera de un volumen; la imagen sigue. |
| ¿Cómo se comunican los servicios? | Por una red bridge y DNS interno de Docker, usando el nombre del servicio. |
| ¿Por qué PostgreSQL no tiene puerto público? | Por seguridad; solo lo acceden los contenedores de la red. |
| ¿Dónde están las contraseñas? | En `.env`, que está fuera de Git; `.env.example` es la plantilla. |
| ¿Qué es un Dockerfile? | El archivo con las instrucciones para construir una imagen. |
| ¿Qué es Docker Compose? | La definición de varios contenedores, redes y volúmenes en un solo YAML. |
| ¿Cómo se monitorean los recursos? | Leyendo `/proc/stat`, `os.freemem()` y `statfs('/')` desde Node. |
| ¿Qué pasa si Node falla? | `restart: unless-stopped` lo reinicia; el healthcheck verifica que responda. |

---

## 12. Ruta de aprendizaje en 90 minutos

1. **15 min:** leer esta guía y quedarse con la frase “contenedor = proceso aislado”.
2. **30 min:** levantar el proyecto en el entorno Ubuntu del equipo y abrir el dashboard.
3. **20 min:** ejecutar `docker compose ps`, `docker logs app`, `docker exec -it entorno_db psql -U monitor_so -d monitoreo_so`.
4. **15 min:** guardar muestras, abrir pgAdmin y ejecutar el notebook.
5. **10 min:** repasar el guion de 5 minutos y dividir quién presenta qué.

---

## 13. Reparto sugerido para el despliegue en Ubuntu

| Responsabilidad | Responsable sugerido |
|---|---|
| Instalar Docker, levantar el stack y resolver errores del entorno | Integrante del equipo con Ubuntu |
| Capturas de pantalla y pruebas de pgAdmin/Jupyter | Integrante del equipo con Ubuntu |
| README, guía técnica y organización del repositorio | Integrante del equipo con Arch Linux |
| Entender y explicar la app de monitoreo y la API | Integrante del equipo con Arch Linux |
| Revisar que ambos sepan defender el proyecto | Ambos |

No se trata de que uno haga todo: se trata de que cada uno domine una parte y pueda explicarla.

---

## 14. Lo mínimo que deben saber para la entrega

- Un contenedor es un proceso aislado, no una VM.
- La imagen es la plantilla; el contenedor es la ejecución.
- Docker Compose levanta varios contenedores con una red y volúmenes.
- Los servicios se comunican por nombre dentro de la red.
- Los datos persisten en volúmenes.
- La app de monitoreo lee `/proc` y llamadas del sistema.
- Todo se levanta con `docker compose up -d --build`.

Con eso pueden defender el proyecto aunque no sepan todos los detalles de Docker.
