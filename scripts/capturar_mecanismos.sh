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

SAMPLES="${SAMPLES:-40}"   # muestras de vmstat/iostat (2 s cada una -> 80 s)
PG_DELAY="${PG_DELAY:-20}" # segundos tras iniciar la captura para tomar PostgreSQL/status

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

start_capture_bg() {
  local name="$1"
  local samples="${2:-$SAMPLES}"
  local ds_samples=$((samples / 2))

  vmstat 2 "$samples" > "$OUT/vmstat_${name}.txt" &
  VM_PID=$!
  iostat -xz 2 "$samples" > "$OUT/iostat_${name}.txt" &
  IO_PID=$!
  (
    : > "$OUT/docker_stats_${name}.txt"
    for _ in $(seq 1 "$ds_samples"); do
      docker stats --no-stream >> "$OUT/docker_stats_${name}.txt" || true
      sleep 2
    done
  ) &
  DS_PID=$!
}

wait_capture_bg() {
  wait "$VM_PID" || true
  wait "$IO_PID" || true
  wait "$DS_PID" || true
}

pg_samples() {
  local name="$1"
  local n="${PG_SAMPLES:-12}"
  {
    echo "-- $name: muestreo repetido de sesiones activas y esperas Lock"
    for i in $(seq 1 "$n"); do
      printf 't=%02d  ' "$i"
      docker compose exec -T -e PGPASSWORD="$PG_PASS" db \
        psql -X -At -U "$PG_USER" -d "$PG_DB" -c \
        "SELECT 'active=' || count(*) FILTER (WHERE state = 'active' AND pid <> pg_backend_pid())
              || ' lock_waits=' || count(*) FILTER (WHERE wait_event_type = 'Lock')
              || ' total_clientes=' || count(*) FILTER (WHERE backend_type = 'client backend')
         FROM pg_stat_activity;" < /dev/null | tr -d '\n'
      echo
      sleep 0.5
    done
  } > "$OUT/pg_${name}_muestras.txt" || true
}

capture_active_pg_and_status() {
  local name="$1"
  local status_name="$2"
  # Se ejecuta mientras el mecanismo sigue activo (duración configurada: 120 s).
  sleep "$PG_DELAY"
  pg_snapshot "$name"
  curl -fsS "$BASE_URL/api/stress/status" > "$OUT/status_${status_name}.txt" || true
  pg_samples "$name"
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
  start_capture_bg "http"
  capture_active_pg_and_status "http" "http"
  wait_capture_bg
  stop_mechanism "httpFlood"
fi

if ask "Query Flood solo"; then
  start_mechanism "queryFlood" \
    '{"mechanism":"queryFlood","config":{"concurrency":10,"durationSec":120,"intervalMs":100}}'
  sleep 5
  start_capture_bg "query"
  capture_active_pg_and_status "query" "query"
  wait_capture_bg
  stop_mechanism "queryFlood"
fi

if ask "Insert Flood solo"; then
  docker compose exec -T -e PGPASSWORD="$PG_PASS" db psql -U "$PG_USER" -d "$PG_DB" -c \
    "SELECT count(*) AS filas_antes FROM stress_events;" < /dev/null > "$OUT/insert_count_antes.txt" || true
  start_mechanism "insertFlood" \
    '{"mechanism":"insertFlood","config":{"batchSize":500,"durationSec":120,"intervalMs":100}}'
  sleep 5
  start_capture_bg "insert"
  capture_active_pg_and_status "insert" "insert"
  wait_capture_bg
  docker compose exec -T -e PGPASSWORD="$PG_PASS" db psql -U "$PG_USER" -d "$PG_DB" -c \
    "SELECT count(*) AS filas_despues FROM stress_events;" < /dev/null > "$OUT/insert_count_despues.txt" || true
  stop_mechanism "insertFlood"
fi

if ask "Lock Contention solo"; then
  start_mechanism "lockContention" \
    '{"mechanism":"lockContention","config":{"workers":8,"durationSec":120,"holdMs":1500}}'
  sleep 5
  start_capture_bg "locks"
  capture_active_pg_and_status "locks" "locks"
  wait_capture_bg
  stop_mechanism "lockContention"
fi

echo "Evidencia guardada en: $OUT"
