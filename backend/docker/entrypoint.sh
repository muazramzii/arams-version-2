#!/bin/sh
# Prepare the application, then hand over to PHP-FPM.
set -e

# Without a supplied key, create one and keep it on the storage volume so it
# survives restarts. A real deployment should supply APP_KEY itself.
if [ -z "$APP_KEY" ]; then
  key_file=storage/app/private/.app_key
  [ -s "$key_file" ] || (umask 077 && php artisan key:generate --show --no-ansi > "$key_file")
  APP_KEY=$(cat "$key_file")
  export APP_KEY
fi

if [ "$1" = "php-fpm" ]; then
  php artisan migrate --force --no-interaction
  php artisan db:seed --force --no-interaction          # reference data; safe to repeat

  # Demo accounts, only into an empty database and never in production.
  if [ "$SEED_DEMO_DATA" = "true" ] && [ "$APP_ENV" != "production" ]; then
    users=$(php artisan tinker --execute='echo App\Models\User::count();' | tr -d '[:space:]')
    [ "$users" = "0" ] && php artisan db:seed --class=DevelopmentSeeder --force --no-interaction
  fi

  php artisan config:cache
  php artisan route:cache
fi

exec "$@"
