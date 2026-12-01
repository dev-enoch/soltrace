#!/usr/bin/env bash
set -euo pipefail

# Lightweight PostgreSQL backup for single-VPS self-hosted deployments.
# Recommended cron: 0 3 * * * /opt/soltrace/scripts/backup-db.sh >> /var/log/soltrace-backup.log 2>&1

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
PG_USER="${POSTGRES_USER:-soltrace}"
PG_DB="${POSTGRES_DB:-soltrace}"

mkdir -p "$BACKUP_DIR"
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
TARGET="$BACKUP_DIR/soltrace_${TIMESTAMP}.sql.gz"

echo "[backup] Dumping database $PG_DB to $TARGET..."
docker compose -f "$COMPOSE_FILE" exec -T postgres pg_dump -U "$PG_USER" "$PG_DB" | gzip > "$TARGET"

echo "[backup] Pruning backups older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -type f -name "soltrace_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete

echo "[backup] Done ($(du -h "$TARGET" | cut -f1))."
