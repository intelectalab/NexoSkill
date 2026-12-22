#!/bin/sh
# Lo único que necesita un administrador de PostgreSQL: roles, permisos y la extensión citext.
# Corre solo al crear la base por primera vez. Se puede repetir sin efecto:
#   docker compose exec db sh /docker-entrypoint-initdb.d/01-roles.sh
#
#   nexo_owner     dueño de las tablas. Solo lo usan las migraciones.
#   nexo_app       con el que se conecta la plataforma. Nunca superusuario ni BYPASSRLS.
#   nexo_platform  equipo de NexoSkill: crear y suspender instituciones.
set -eu
run() { psql -q -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" "$@"; }

export PGOPTIONS='-c client_min_messages=warning'
run -d postgres -v app="$NEXO_APP_PASSWORD" -v owner="$NEXO_OWNER_PASSWORD" -v platform="$NEXO_PLATFORM_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS', r) FROM unnest(ARRAY['nexo_owner','nexo_app','nexo_platform']) r
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec
ALTER ROLE nexo_owner    PASSWORD :'owner';
ALTER ROLE nexo_app      PASSWORD :'app';
ALTER ROLE nexo_platform PASSWORD :'platform';
GRANT nexo_platform TO nexo_owner;     -- para entregarle las funciones que leen entre instituciones
SQL

# En producción no hay base de pruebas
pruebas=nexo_test
[ -z "${SIN_BASE_DE_PRUEBAS:-}" ] || pruebas=
if [ -n "$pruebas" ]; then
  run -d postgres <<'SQL'
SELECT 'CREATE DATABASE nexo_test' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'nexo_test') \gexec
SQL
fi

for base in "$POSTGRES_DB" $pruebas; do
  run -d "$base" -v base="$base" <<'SQL'
CREATE EXTENSION IF NOT EXISTS citext;
REVOKE ALL ON DATABASE :"base" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"base" TO nexo_app, nexo_platform;
GRANT CONNECT, CREATE ON DATABASE :"base" TO nexo_owner;
GRANT USAGE, CREATE ON SCHEMA public TO nexo_owner;
GRANT USAGE ON SCHEMA public TO nexo_app, nexo_platform;
SQL
done
