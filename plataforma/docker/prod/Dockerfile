# Imágenes de producción. Se construyen con compose.prod.yaml.
FROM node:22-bookworm-slim AS interfaz
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
ARG APP_DOMAIN
RUN VITE_APP_DOMAIN="$APP_DOMAIN" npx vite build

FROM php:8.4-fpm-bookworm AS php
RUN apt-get update \
 && apt-get install -y --no-install-recommends unzip libpq-dev libzip-dev libicu-dev libpng-dev libjpeg62-turbo-dev libwebp-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp \
 && docker-php-ext-install -j"$(nproc)" bcmath exif gd intl opcache pcntl pdo_pgsql sockets zip \
 && pecl install redis && docker-php-ext-enable redis \
 && rm -rf /var/lib/apt/lists/* /tmp/pear

FROM php AS app
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --no-progress
COPY . .
# Las páginas del sitio de ventas salen del servidor, con la misma interfaz que sirve Caddy
COPY --from=interfaz /web/dist/index.html resources/site/index.html
RUN mkdir -p bootstrap/cache storage/app/files storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
 && composer dump-autoload --no-dev --classmap-authoritative --no-scripts \
 && CACHE_STORE=array php artisan package:discover \
 && chown -R www-data:www-data storage bootstrap/cache
COPY docker/php/nexo.ini docker/prod/produccion.ini /usr/local/etc/php/conf.d/
COPY docker/prod/fpm.conf /usr/local/etc/php-fpm.d/zz-nexo.conf
USER www-data
ENTRYPOINT ["sh", "/app/docker/prod/arranque.sh"]
CMD ["php-fpm"]

FROM caddy:2-alpine AS web
COPY docker/prod/Caddyfile /etc/caddy/Caddyfile
COPY --from=interfaz /web/dist /srv

FROM postgres:17-bookworm AS respaldo
RUN apt-get update && apt-get install -y --no-install-recommends restic ca-certificates openssh-client && rm -rf /var/lib/apt/lists/*
COPY docker/db/01-roles.sh docker/prod/respaldo.sh /usr/local/bin/
ENTRYPOINT ["bash", "/usr/local/bin/respaldo.sh"]
CMD ["vigilar"]
