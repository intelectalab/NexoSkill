#!/bin/sh
# Prepara la configuración con las variables del servidor y arranca lo que se pida.
set -eu
cd /app
php artisan config:cache -q
php artisan route:cache -q
php artisan view:cache -q
exec "$@"
