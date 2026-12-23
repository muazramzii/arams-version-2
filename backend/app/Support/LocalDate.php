<?php

namespace App\Support;

use Illuminate\Support\Carbon;

/**
 * Calendar dates as people at UTHM mean them.
 *
 * Timestamps are stored in UTC, but "today", a deadline and an appointment's
 * first day are Malaysian dates. Taking them from the UTC clock gives
 * yesterday's date until 8 in the morning.
 */
class LocalDate
{
    public static function now(): Carbon
    {
        return now(config('app.local_timezone'));
    }

    public static function today(): string
    {
        return self::now()->toDateString();
    }

    /** A deadline includes its own day: it has passed only once that day ends. */
    public static function hasPassed(?Carbon $date, ?Carbon $asOf = null): bool
    {
        if ($date === null) {
            return false;
        }

        $asOf = ($asOf ?? now())->copy()->setTimezone(config('app.local_timezone'));

        return $asOf->toDateString() > $date->toDateString();
    }
}
