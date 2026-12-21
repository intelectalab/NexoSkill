#!/bin/sh
# Solo corre al crear la base por primera vez. Los roles son los del kit (database/sql/00_base.sql).
# La aplicación usa nexo_app; las migraciones, nexo_owner. Ninguno es superusuario.
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v app="$NEXO_APP_PASSWORD" -v owner="$NEXO_OWNER_PASSWORD" -v platform="$NEXO_PLATFORM_PASSWORD" <<'SQL'
CREATE ROLE nexo_owner    LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'owner';
CREATE ROLE nexo_app      LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'app';
CREATE ROLE nexo_platform LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'platform';
SQL
