#!/usr/bin/env bash
# Captura evidencia individual de los cuatro mecanismos de estrés.
# Uso: ./scripts/capturar_mecanismos.sh
# No modifica el repositorio remoto. Solo crea archivos en docs/evidencias/miniproyecto/actividad2/mecanismos/.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

OUT="docs/evidencias/miniproyecto/actividad2/mecanismos"
mkdir -p "$OUT"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

BASE_URL="${STRESS_URL:-http://localhost:3001}"
PG_USER="${POSTGRES_USER:-monitor_so}"
PG_DB="${POSTGRES_DB:-monitoreo_so}"
PG_PASS="${POSTGRES_PASSWORD:-so-tulua-2026}"

for cmd in curl docker vmstat iostat; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Falta el comando: $cmd" >&2
    exit 1
  fi
done

start_mechanism() {
  local name="$1"
  local payload="$2"
  echo "Iniciando $name..."
  curl -fsS -X POST "$BASE_URL/api/stress/start" \
    -H 'Content-Type: application/json' \
    -d "$payload" > "$OUT/start_${name}.json"
}

stop_mechanism() {
  local name="$1"
  echo "Deteniendo $name..."
  curl -fsS -X POST "$BASE_URL/api/stress/stop" \
    -H 'Content-Type: application/json' \
    -d "{\"mechanism\":\"$name\"}" > "$OUT/stop_${name}.json" || true
}

verify_stopped() {
  local status
  status="$(curl -fsS "$BASE_URL/api/stress/status" 2>/dev/null || true)"
  [ -n "$status" ] || return 1
  if printf '%s' "$status" | grep -Eq '"running"[[:space:]]*:[[:space:]]*true'; then
    return 1
  fi
  printf '%s\n' "$status" > "$OUT/status_final.json"
  return 0
}

cleanup() {
  echo "Deteniendo mecanismos y verificando el estado final..."

  if curl -fsS -X POST "$BASE_URL/api/stress/stop" \
    -H 'Content-Type: application/json' \
    -d '{"all":true}' > "$OUT/stop_all.json" 2>/dev/null; then
    local intento
    for intento in 1 2 3 4 5 6 7 8 9 10; do
      if verify_stopped; then
        echo "Todos los mecanismos quedaron detenidos."
        return 0
      fi
      sleep 2
    done
    echo "Aviso: el panel todavía marca mecanismos activos." >&2
    return 1
  fi

  echo "Aviso: no se pudo contactar con el panel para detener los mecanismos." >&2
  return 1
}
trap cleanup EXIT

pg_snapshot() {
  local name="$1"
  {
    echo "-- $name: resumen de actividad"
    docker compose exec -T -e PGPASSWORD="$PG_PASS" db \
      psql -U "$PG_USER" -d "$PG_DB" <<'SQL1'
SELECT state, wait_event_type, count(*)
FROM pg_stat_activity
GROUP BY state, wait_event_type
ORDER BY count(*) DESC;
SQL1

    echo "-- $name: bloqueos no concedidos"
    docker compose exec -T -e PGPASSWORD="$PG_PASS" db \
      psql -U "$PG_USER" -d "$PG_DB" <<'SQL2'
SELECT pid, relation::regclass, mode, granted
FROM pg_locks
WHERE NOT granted;
SQL2

    echo "-- $name: consultas activas largas"
    docker compose exec -T -e PGPASSWORD="$PG_PASS" db \
      psql -U "$PG_USER" -d "$PG_DB" <<'SQL3'
SELECT pid, now() - query_start AS duration, state, wait_event_type, left(query, 100) AS query
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY duration DESC;
SQL3
  } > "$OUT/pg_${name}.txt"
}

capture_system() {
  local name="$1"
  local samples="${2:-45}"

  vmstat 2 "$samples" > "$OUT/vmstat_${name}.txt" &
  local vm_pid=$!
  iostat -xz 2 "$samples" > "$OUT/iostat_${name}.txt" &
  local io_pid=$!

  : > "$OUT/docker_stats_${name}.txt"
  for _ in $(seq 1 "$samples"); do
    docker stats --no-stream >> "$OUT/docker_stats_${name}.txt" || true
    sleep 2
  done

  wait "$vm_pid" || true
  wait "$io_pid" || true
}

ask() {
  local label="$1"
  local answer
  read -r -p "¿Capturar $label ahora? [s/N] " answer
  case "$answer" in
    s|S|si|SI|Sí|sí) return 0 ;;
    *) return 1 ;;
  esac
}

if ask "HTTP Flood solo"; then
  start_mechanism "httpFlood" \
    '{"mechanism":"httpFlood","config":{"concurrency":16,"durationSec":120,"intervalMs":50,"work":1000}}'
  sleep 5
  capture_system "http" 45
  pg_snapshot "http"
  curl -fsS "$BASE_URL/api/stress/status" > "$OUT/status_http.txt" || true
  stop_mechanism "httpFlood"
fi

if ask "Query Flood solo"; then
  start_mechanism "queryFlood" \
    '{"mechanism":"queryFlood","config":{"concurrency":10,"durationSec":120,"intervalMs":100}}'
  sleep 5
  capture_system "query" 45
  pg_snapshot "query"
  curl -fsS "$BASE_URL/api/stress/status" > "$OUT/status_query.txt" || true
  stop_mechanism "queryFlood"
fi

if ask "Insert Flood solo"; then
  docker compose exec -T -e PGPASSWORD="$PG_PASS" db psql -U "$PG_USER" -d "$PG_DB" -c \
    "SELECT count(*) AS filas_antes FROM stress_events;" > "$OUT/insert_count_antes.txt" || true
  start_mechanism "insertFlood" \
    '{"mechanism":"insertFlood","config":{"batchSize":500,"durationSec":120,"intervalMs":100}}'
  sleep 5
  capture_system "insert" 45
  pg_snapshot "insert"
  docker compose exec -T -e PGPASSWORD="$PG_PASS" db psql -U "$PG_USER" -d "$PG_DB" -c \
    "SELECT count(*) AS filas_despues FROM stress_events;" > "$OUT/insert_count_despues.txt" || true
  stop_mechanism "insertFlood"
fi

if ask "Lock Contention solo"; then
  start_mechanism "lockContention" \
    '{"mechanism":"lockContention","config":{"workers":8,"durationSec":120,"holdMs":1500}}'
  sleep 5
  capture_system "locks" 45
  pg_snapshot "locks"
  curl -fsS "$BASE_URL/api/stress/status" > "$OUT/status_locks.txt" || true
  stop_mechanism "lockContention"
fi

echo "Evidencia guardada en: $OUT"
