#!/usr/bin/env bash
# Requisito: una base vacía. Crea los roles y las tablas, y corre la guardia y las pruebas.
# Uso: ADMIN=postgres DB=nexo ./database/ejecutar.sh
set -euo pipefail
cd "$(dirname "$0")"; ADMIN="${ADMIN:-postgres}"; DB="${DB:-nexo}"
for f in sql/[0-9]*.sql; do echo "== $f"; psql -q -U "$ADMIN" -d "$DB" -v ON_ERROR_STOP=1 -f "$f"; done
psql -U "$ADMIN" -d "$DB" -f tests/01_aislamiento.sql
