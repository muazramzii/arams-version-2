<?php

namespace App\Console\Commands;

use App\Enums\AssignmentStatus;
use App\Models\KpiAssignment;
use App\Services\Kpi\KpiProgressCalculator;
use App\Services\Notification\NotificationService;
use App\Support\LocalDate;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

/**
 * Daily: remind people of deadlines that are close, and close those that passed.
 *
 * Status was only ever worked out when a record was approved, so a target whose
 * deadline went by quietly stayed "in progress" for good.
 */
class CheckKpiDeadlines extends Command
{
    protected $signature = 'arams:kpi-deadlines';

    protected $description = 'Send KPI deadline reminders and mark overdue targets as missed';

    /** Days before the deadline on which a reminder is due. */
    private const REMIND_AT = [30, 7, 1];

    public function handle(KpiProgressCalculator $calculator, NotificationService $notifications): int
    {
        $today = Carbon::parse(LocalDate::today());
        $reminded = $missed = 0;

        KpiAssignment::query()
            ->where('status', AssignmentStatus::Open->value)
            ->whereNotNull('deadline')
            ->whereDate('deadline', '<=', $today->copy()->addDays(max(self::REMIND_AT))->toDateString())
            ->with(['target.measure', 'target.period', 'target.assignments', 'staffProfile:id,user_id', 'progress'])
            ->chunkById(200, function ($assignments) use ($today, $calculator, $notifications, &$reminded, &$missed) {
                foreach ($assignments as $assignment) {
                    $daysLeft = (int) $today->diffInDays(Carbon::parse($assignment->deadline->toDateString()), false);

                    if ($daysLeft < 0) {
                        $calculator->recomputeTarget($assignment->target);
                        $missed++;
                    } elseif ($assignment->staffProfile?->user_id
                        && $notifications->kpiDeadlineNear($assignment, $daysLeft, self::REMIND_AT)) {
                        $reminded++;
                    }
                }
            });

        Log::info('kpi.deadlines_checked', ['reminded' => $reminded, 'overdue' => $missed]);
        $this->info("{$reminded} reminded, {$missed} overdue.");

        return self::SUCCESS;
    }
}
