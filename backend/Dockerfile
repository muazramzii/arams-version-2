# syntax=docker/dockerfile:1

# ── Dependencies ────────────────────────────────────────────
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction --no-progress
COPY . .
RUN composer dump-autoload --no-dev --optimize --no-scripts

# ── Runtime: PHP-FPM 8.2, the version the code targets ──────
FROM php:8.2-fpm-alpine AS runtime

RUN docker-php-ext-install -j"$(nproc)" pdo_mysql bcmath opcache

COPY --from=vendor /app /var/www/html
COPY docker/php.ini /usr/local/etc/php/conf.d/arams.ini
COPY docker/fpm.conf /usr/local/etc/php-fpm.d/zz-arams.conf
COPY docker/entrypoint.sh /usr/local/bin/arams-entrypoint

WORKDIR /var/www/html

RUN chmod +x /usr/local/bin/arams-entrypoint \
 && mkdir -p storage/app/private storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache

USER www-data

EXPOSE 9000
ENTRYPOINT ["arams-entrypoint"]
CMD ["php-fpm"]

HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD php -r 'exit(@fsockopen("127.0.0.1", 9000) ? 0 : 1);'
