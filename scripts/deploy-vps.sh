#!/usr/bin/env bash
set -euo pipefail

# Zero-effort single-VPS pull, schema sync, and rolling restart script.
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

if [ ! -f ".env" ]; then
  echo "Error: .env file not found. Copy .env.example to .env and fill credentials."
  exit 1
fi

echo "[deploy] Pulling latest code and container images..."
git pull --ff-only
docker compose -f "$COMPOSE_FILE" pull --ignore-pull-failures || true

echo "[deploy] Building / updating services if needed..."
docker compose -f "$COMPOSE_FILE" build

echo "[deploy] Applying Prisma schema..."
docker compose -f "$COMPOSE_FILE" run --rm migrate

echo "[deploy] Starting containers..."
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans

echo "[deploy] Checking health..."
sleep 5
docker compose -f "$COMPOSE_FILE" ps
