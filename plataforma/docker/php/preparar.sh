#!/bin/sh
# Deja listo el proyecto antes de encender lo demás. Se puede repetir sin efecto.
set -eu
[ -f .env ] || cp .env.example .env
# Clave nueva desde S09: un .env anterior no la tiene
grep -q '^MATH_TOKEN=' .env || printf '\nMATH_TOKEN=solo_local_matematica\n' >> .env
composer install --no-interaction --no-progress
grep -q '^APP_KEY=base64:' .env || php artisan key:generate --force
php artisan migrate --database=pgsql_owner --force
