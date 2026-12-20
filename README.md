<div align="center">

# SO-Entorno-Bajo-Estres — Servidor de aplicaciones bajo estrés

[![Docker](https://img.shields.io/badge/Docker-Containers-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![OS](https://img.shields.io/badge/SO-Linux-2E7D32?logo=linux&logoColor=white)](https://www.kernel.org/)
[![Stack](https://img.shields.io/badge/Stack-Next.js%20%7C%20Node%20%7C%20Postgres-111827)](https://nextjs.org/)
[![Universidad](https://img.shields.io/badge/Universidad%20del%20Valle-Sistemas%20Operativos-005CA9)](#)

**Miniproyecto de Sistemas Operativos** · Universidad del Valle, Sede Tuluá · 3er semestre

</div>

---

## ¿De qué trata?

Se construye un **entorno reproducible con Docker Compose** donde se despliega una aplicación web junto a PostgreSQL, pgAdmin y Jupyter Lab. Sobre ese entorno se ejecutan **cuatro mecanismos de estrés** para observar en tiempo real cómo responden CPU, memoria, disco, I/O y bloqueos del sistema operativo.

> La idea central: **provocar estrés → observar con herramientas reales (`htop`, `vmstat`, `iostat`, `docker stats`, `pg_stat_activity`) → explicar la cadena causal.**

## Integrantes

| Integrante | Código |
|---|---|
| Johan Benitez Quiñonez | 202569163 |
| Diego Garzón Marín | 202569159 |

## Video de sustentación

[![Sustentación: Servidor de Aplicaciones Bajo Estrés](https://img.youtube.com/vi/hTAEfcQqNv4/maxresdefault.jpg)](https://youtu.be/hTAEfcQqNv4)

▶️ **[Ver el video en YouTube](https://youtu.be/hTAEfcQqNv4)** · Sustentación del miniproyecto — Johan Benitez y Diego Garzón

## Arquitectura

```mermaid
flowchart TB
    U[Navegador] --> W[Nginx :8080<br/>dashboard base]
    U --> S[Panel de estrés :3001<br/>Next.js]
    W --> A[API Node/Express :3000]
    S --> PG[(PostgreSQL :5432)]
    A --> PG
    A --> OS[Métricas del SO<br/>/proc, os, statfs]
    S --> E[Motor de estrés<br/>HTTP · Query · Insert · Locks]
    E --> OS
    E --> PG
    P[pgAdmin :5050] --> PG
    J[Jupyter :8888] --> PG
    PG --> V[(Volumen persistente)]
```

| Servicio | Tecnología | Puerto | Rol |
|---|---|---:|---|
| `web` | Nginx | 8080 | Dashboard de monitoreo + proxy inverso |
| `app` | Node.js / Express | interno 3000 | API de métricas del SO |
| `stress` | Next.js 14 + TS | 3001 | **Panel y API de estrés (miniproyecto)** |
| `db` | PostgreSQL 16 | interno 5432 | Datos y tablas de estrés |
| `pgadmin` | pgAdmin 4 | 5050 | Administración de PostgreSQL |
| `jupyter` | SciPy + PyTorch CPU | 8888 | Notebooks de análisis y estrés de IA |

## Puesta en marcha

```bash
git clone https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
cd SO-Entorno-Bajo-Estres
cp .env.example .env
docker compose up -d --build
docker compose ps
```

**URLs:**

- Panel de estrés → <http://localhost:3001>
- Dashboard base → <http://localhost:8080>
- pgAdmin → <http://localhost:5050>
- Jupyter → <http://localhost:8888>

## Mecanismos de estrés

| Mecanismo | Recurso estresado | Cómo observarlo |
|---|---|---|
| **HTTP Flood** | Event loop / CPU de Node (`entorno_stress`) | `docker stats`, `htop` |
| **Query Flood** | CPU de PostgreSQL (JOIN + agregaciones) | `pg_stat_activity`, `htop` |
| **Insert Flood** | I/O de disco y WAL | `vmstat 2`, `iostat -xz 2` |
| **Lock Contention** | Concurrencia / bloqueos de fila | `pg_locks`, `pg_stat_activity` |
| **Estrés de IA** | CPU/RAM con PyTorch en Jupyter | `docker stats`, notebook |

Guía completa de uso y cadena causal: [`docs/miniproyecto/MINIPROYECTO.md`](docs/miniproyecto/MINIPROYECTO.md)

Para capturar evidencia individual por mecanismo: [`docs/miniproyecto/EVIDENCIA_MECANISMOS.md`](docs/miniproyecto/EVIDENCIA_MECANISMOS.md)

## Estructura del repositorio

```text
entorno/        servicios base: nginx, node, postgres, pgadmin y jupyter
miniproyecto/   app de estrés (miniproyecto/stress/) y notebook de IA (notebooks/)
scripts/        levantar.sh y verificar.sh
docs/           guías, documentación base, consigna y evidencias
```

La estructura completa está en [`docs/GUIA.md`](docs/GUIA.md).

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/miniproyecto/MINIPROYECTO.md`](docs/miniproyecto/MINIPROYECTO.md) | Estrés, métricas y análisis del miniproyecto |
| [`docs/miniproyecto/ESTADO_ENTREGA.md`](docs/miniproyecto/ESTADO_ENTREGA.md) | Lo que ya quedó y lo que falta para entregar |
| [`docs/informe/Informe IEEE - Servidor de Aplicaciones Bajo Estrés.pdf`](<docs/informe/Informe IEEE - Servidor de Aplicaciones Bajo Estrés.pdf>) | Informe IEEE actualizado |
| [`docs/informe/Informe IEEE - Servidor de Aplicaciones Bajo Estrés.md`](<docs/informe/Informe IEEE - Servidor de Aplicaciones Bajo Estrés.md>) | Fuente del informe |
| [`docs/guias/GUIA-MINIPROYECTO.pdf`](docs/guias/GUIA-MINIPROYECTO.pdf) | Guía del miniproyecto |
| [`docs/guias/Mini-proyecto-SO.pdf`](docs/guias/Mini-proyecto-SO.pdf) | Enunciado / consigna |
| [`docs/entorno-base/README.md`](docs/entorno-base/README.md) | Documentación original del entorno (API, persistencia, capturas) |
| [`docs/entorno-base/CONCEPTOS.md`](docs/entorno-base/CONCEPTOS.md) | Docker explicado desde Linux: procesos, hilos y contenedores |
| [`docs/entorno-base/DESPLIEGUE-UBUNTU.md`](docs/entorno-base/DESPLIEGUE-UBUNTU.md) | Despliegue y evidencias en Ubuntu |
| [`docs/GUIA.md`](docs/GUIA.md) / [`docs/GUIA.pdf`](docs/GUIA.pdf) | Guía de despliegue paso a paso |
| [`docs/evidencias/README.md`](docs/evidencias/README.md) | Evidencias en Arch y Ubuntu |

## Comandos útiles

```bash
./scripts/levantar.sh      # levantar el entorno
./scripts/verificar.sh     # verificar servicios y API

docker stats               # CPU/RAM en vivo por contenedor
docker compose logs -f stress
docker compose down        # detener (conserva datos)
docker compose down -v     # detener y borrar volúmenes 
```

## Para el profesor (verificación rápida)

El repositorio incluye `.env.example` y `.env.demo` con **credenciales de demostración listas para usar**. Puedes levantar el entorno sin inventar valores:

```bash
git clone https://github.com/Dio-Brando-4/SO-Entorno-Bajo-Estres.git
cd SO-Entorno-Bajo-Estres
cp .env.example .env        # o: cp .env.demo .env
docker compose up -d --build
docker compose ps
./scripts/verificar.sh      # comprueba servicios y API
```

**Credenciales de prueba (funcionales):**

| Servicio | Dato | Valor |
|---|---|---|
| PostgreSQL | Usuario / contraseña / BD | `monitor_so` / `so-tulua-2026` / `monitoreo_so` |
| pgAdmin | Correo / contraseña | `diego.garzon@correounivalle.edu.co` / `so-lab-2026` |
| Jupyter | Token | `so-lab-jupyter-2026` |

Con esos datos se puede entrar a pgAdmin, consultar la tabla `metricas` / `stress_*` y ejecutar los notebooks. Si quieres cambiarlos, edita `.env` **después** de clonar (ese archivo no se versiona).

## Seguridad

`.env` (con credenciales reales) está ignorado por Git. Lo que sí se versiona es `.env.example` / `.env.demo`, con credenciales **públicas de demostración** para que cualquiera pueda reproducir y verificar el entorno. En un despliegue real, cambia esos valores.

---

<div align="center">

Hecho con Docker y mucha observación del kernel · **Sistemas Operativos 2026**

</div>
