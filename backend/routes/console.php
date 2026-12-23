<?php

use Illuminate\Support\Facades\Schedule;

// Malaysian time: reminders arrive at the start of the working day.
Schedule::command('arams:kpi-deadlines')->dailyAt('08:00')->timezone(config('app.local_timezone'))->withoutOverlapping();
Schedule::command('arams:clean-up')->dailyAt('02:30')->timezone(config('app.local_timezone'))->withoutOverlapping();
