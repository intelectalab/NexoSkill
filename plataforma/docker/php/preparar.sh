#!/bin/sh
# Deja listo el proyecto antes de encender lo demás. Se puede repetir sin efecto.
set -eu
[ -f .env ] || cp .env.example .env
composer install --no-interaction --no-progress
grep -q '^APP_KEY=base64:' .env || php artisan key:generate --force
php artisan migrate --database=pgsql_owner --force
