<?php

namespace App\Services\Kpi;

use App\Models\KpiAssignment;
use App\Models\KpiTarget;
use App\Models\StaffProfile;
use App\Models\User;
use App\Services\Audit\AuditLogger;
use App\Services\Notification\NotificationService;
use Illuminate\Support\Facades\DB;

/**
 * Gives a researcher a target and credits what they have already done.
 *
 * Assigning in ARAMS 1.0 meant filling four criteria columns on a task row.
 * Here the target and its criteria are proper records evaluated by one engine.
 */
class KpiAssignmentService
{
    public function __construct(
        private readonly KpiProgressCalculator $calculator,
        private readonly NotificationService $notifications,
        private readonly AuditLogger $audit,
    ) {}

    /** May this person set targets for that researcher? */
    public function mayAssign(User $assigner, StaffProfile $staff): bool
    {
        if ($assigner->isAdmin()) {
            return true;
        }

        $facultyId = $staff->currentFacultyId();

        return $facultyId !== null && $assigner->canValidateForFaculty($facultyId);
    }

    /**
     * @param array{kpi_period_id: int, kpi_measure_id: int, target_value: float|int|string,
     *     deadline?: ?string, description?: ?string, quartile?: ?string, indexing_code?: ?string} $terms
     */
    public function assign(User $assigner, StaffProfile $staff, array $terms): KpiAssignment
    {
        $assignment = DB::transaction(function () use ($assigner, $staff, $terms) {
            $target = $this->targetFor($assigner, $staff, $terms);

            return KpiAssignment::updateOrCreate(
                ['kpi_target_id' => $target->id, 'staff_profile_id' => $staff->id],
                [
                    'assigned_by_staff_profile_id' => $assigner->staffProfile?->id,
                    'assigned_at' => now(),
                    'deadline'    => $terms['deadline'] ?? null,
                    'status'      => 'OPEN',
                    'closed_at'   => null,
                ],
            );
        });

        $this->audit->log(AuditLogger::KPI_ASSIGNED, $assignment, null, ['staff_profile_id' => $staff->id] + $terms);

        if ($staff->user_id) {
            $this->notifications->kpiAssigned($staff->user_id, [
                'assignment_id' => $assignment->id,
                'measure'       => $assignment->target->measure->label,
                'target_value'  => (float) $assignment->target->target_value,
                'period'        => $assignment->target->period->code,
                'deadline'      => $assignment->deadline?->toDateString(),
            ]);
        }

        // D4: credit follows the work's own date, so approved work already
        // inside the period counts at once.
        $this->calculator->backfillTarget(
            $assignment->target->fresh(['criteria', 'measure', 'period', 'assignments'])
        );

        return $assignment->fresh(['progress', 'target.measure']);
    }

    private function targetFor(User $assigner, StaffProfile $staff, array $terms): KpiTarget
    {
        $quartile = $terms['quartile'] ?? null;
        $indexing = isset($terms['indexing_code']) ? strtoupper($terms['indexing_code']) : null;

        $target = KpiTarget::updateOrCreate(
            [
                'kpi_period_id'  => $terms['kpi_period_id'],
                'kpi_measure_id' => $terms['kpi_measure_id'],
                'scope_type'     => 'STAFF',
                'scope_id'       => $staff->id,
                // "1 Q1 paper" and "3 papers of any kind" are different asks on
                // the same measure and period, so the criteria are in the key.
                'variant_code'   => "STAFF-{$staff->id}-" . (strtoupper($quartile . $indexing) ?: 'ANY'),
            ],
            [
                'target_value' => $terms['target_value'],
                'description'  => $terms['description'] ?? null,
                'created_by'   => $assigner->id,
            ],
        );

        $target->criteria()->delete();

        if ($quartile) {
            $target->criteria()->create(['field_path' => 'quartile', 'operator' => '=', 'value' => $quartile]);
        }

        if ($indexing) {
            // `contains`, never `=`: a paper in Scopus and WoS satisfies both.
            $target->criteria()->create(['field_path' => 'indexings', 'operator' => 'contains', 'value' => $indexing]);
        }

        return $target;
    }
}
