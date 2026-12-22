# Imagen de desarrollo. La de producción está en docker/prod.
FROM php:8.4-cli-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends git unzip libpq-dev libzip-dev libicu-dev libpng-dev libjpeg62-turbo-dev libwebp-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp \
 && docker-php-ext-install -j"$(nproc)" bcmath exif gd intl pcntl pdo_pgsql sockets zip \
 && pecl install redis && docker-php-ext-enable redis \
 && rm -rf /var/lib/apt/lists/* /tmp/pear
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
COPY docker/php/nexo.ini /usr/local/etc/php/conf.d/zz-nexo.ini
WORKDIR /app
