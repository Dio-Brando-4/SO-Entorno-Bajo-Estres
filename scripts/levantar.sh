#!/usr/bin/env bash
# Levanta todo el entorno con un solo comando.
# Si no existe .env, lo crea automáticamente a partir de .env.example.

set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker no está instalado. Instálalo primero y vuelve a intentar."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose no está disponible. Instala el plugin 'docker compose'."
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Se creó el archivo .env a partir de .env.example."
  echo "No necesitas editarlo para probar el proyecto."
fi

echo "Construyendo y levantando los servicios..."
docker compose up -d --build

echo
echo "Listo. Abre estas direcciones:"
echo "  Dashboard:  http://localhost:8080"
echo "  pgAdmin:    http://localhost:5050"
echo "  Jupyter:    http://localhost:8888"
echo
docker compose ps
