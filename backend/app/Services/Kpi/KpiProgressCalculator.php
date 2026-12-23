<?php

namespace App\Services\Kpi;

use App\Enums\DatePrecision;
use App\Enums\KpiSourceKind;
use App\Models\KpiAssignment;
use App\Models\KpiContribution;
use App\Models\KpiProgress;
use App\Models\KpiTarget;
use App\Models\ResearchRecord;
use App\Services\Notification\NotificationService;
use App\Support\LocalDate;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * D4: credit follows the research record's own effective date.
 *
 * ARAMS 1.0 counted a lecturer's entire career on every approval, because
 * tbl_kpi_task had no period column at all — one live task reads target 1
 * against progress 19. Worse, progress was an incrementing counter that could
 * never fall, so a record later rejected or deleted left the target
 * permanently satisfied.
 *
 * Here progress is *derived* from kpi_contributions and recomputed from
 * scratch, so it is idempotent and can go down.
 */
class KpiProgressCalculator
{
    public function __construct(
        private readonly CriteriaEvaluator $criteria,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * Re-evaluate every target this record could contribute to.
     * Safe to call repeatedly — contributions are replaced, not accumulated.
     */
    public function recomputeForRecord(ResearchRecord $record): void
    {
        DB::transaction(function () use ($record) {
            // Clear first, so a record that no longer qualifies loses its credit.
            $affected = KpiContribution::where('research_record_id', $record->id)
                ->pluck('kpi_target_id')
                ->unique();

            KpiContribution::where('research_record_id', $record->id)->delete();

            if ($this->counts($record)) {
                foreach ($this->matchingTargets($record) as $target) {
                    $this->credit($target, $record);
                    $affected->push($target->id);
                }
            }

            foreach ($affected->unique() as $targetId) {
                if ($target = KpiTarget::find($targetId)) {
                    $this->recomputeTarget($target);
                }
            }

            Log::info('kpi.progress_recalculated', [
                'entity_type' => 'research_record',
                'entity_id'   => $record->id,
                'targets'     => $affected->unique()->values()->all(),
            ]);
        });
    }

    /**
     * A record counts only when approved, not deleted, and placeable in time.
     * The third condition is what keeps the 88 dateless migrated records —
     * 70 grants and all 18 IP records — out of period-scoped figures.
     */
    private function counts(ResearchRecord $record): bool
    {
        return $record->deleted_at === null
            && $record->submission?->status->value === 'APPROVED'
            && $record->effective_date !== null
            && $record->effective_date_precision !== DatePrecision::Unknown;
    }

    /** @return \Illuminate\Support\Collection<int, KpiTarget> */
    private function matchingTargets(ResearchRecord $record)
    {
        $ownerId   = $record->owner_staff_profile_id;
        $facultyId = $record->attributed_faculty_id;

        return KpiTarget::query()
            ->with(['period', 'measure', 'criteria'])
            ->whereHas('measure', fn ($q) => $q
                ->where('source_kind', KpiSourceKind::ResearchRecord->value)
                ->where('research_type_id', $record->research_type_id))
            ->whereHas('period', fn ($q) => $q
                ->whereDate('start_date', '<=', $record->effective_date)
                ->whereDate('end_date', '>=', $record->effective_date))
            ->where(function ($q) use ($ownerId, $facultyId) {
                $q->where('scope_type', 'INSTITUTION')
                  ->orWhere(fn ($s) => $s->where('scope_type', 'FACULTY')->where('scope_id', $facultyId))
                  ->orWhere(fn ($s) => $s->where('scope_type', 'STAFF')->where('scope_id', $ownerId));
            })
            ->get()
            ->filter(fn (KpiTarget $t) => $this->criteria->matches($t, $record));
    }

    private function credit(KpiTarget $target, ResearchRecord $record): void
    {
        $value = $this->contributedValue($target, $record);

        // STAFF-scope targets may also be an explicit TDPP assignment.
        $assignmentId = $target->scope_type->value === 'STAFF'
            ? KpiAssignment::where('kpi_target_id', $target->id)
                ->where('staff_profile_id', $record->owner_staff_profile_id)
                ->value('id')
            : null;

        KpiContribution::updateOrCreate(
            [
                'kpi_target_id'      => $target->id,
                'kpi_assignment_id'  => $assignmentId,
                'research_record_id' => $record->id,
            ],
            [
                'contributed_value' => $value,
                'counted_on'        => $record->effective_date,
            ],
        );
    }

    private function contributedValue(KpiTarget $target, ResearchRecord $record): float
    {
        $measure = $target->measure;

        if ($measure->aggregation->value === 'COUNT') {
            return 1.0;
        }

        $detail = $record->detail();
        $column = $measure->value_column;

        return $detail && $column ? (float) ($detail->{$column} ?? 0) : 0.0;
    }

    /**
     * Scan existing approved work and credit whatever this target should
     * already have counted, then recompute.
     *
     * Needed because recomputeForRecord only runs when a record is approved.
     * A target created afterwards would otherwise start at zero and silently
     * discard a lecturer's existing output for that period — which is not what
     * D4 means. Assigning "3 papers in 2026" halfway through 2026 has to count
     * the two already published.
     *
     * Idempotent: the target's contributions are replaced as a set, which also
     * drops credit for records its criteria no longer match.
     */
    public function backfillTarget(KpiTarget $target): void
    {
        $target->loadMissing(['period', 'measure', 'criteria', 'assignments']);

        if ($target->measure?->source_kind !== KpiSourceKind::ResearchRecord) {
            $this->recomputeTarget($target);

            return;
        }

        $records = ResearchRecord::query()
            ->countable()
            ->datePlaceable()
            ->whereNull('research_records.deleted_at')
            ->where('research_records.research_type_id', $target->measure->research_type_id)
            ->whereBetween('research_records.effective_date', [
                $target->period->start_date,
                $target->period->end_date,
            ])
            ->when(
                $target->scope_type->value === 'STAFF',
                fn ($q) => $q->where('research_records.owner_staff_profile_id', $target->scope_id),
            )
            ->when(
                $target->scope_type->value === 'FACULTY',
                fn ($q) => $q->where('research_records.attributed_faculty_id', $target->scope_id),
            )
            ->with(['researchType', ...$this->relationsNeededBy($target)])
            ->get();

        $credited = DB::transaction(function () use ($target, $records) {
            $matching = $records->filter(fn (ResearchRecord $r) => $this->criteria->matches($target, $r));

            $this->replaceContributions($target, $matching);

            $this->recomputeTarget($target);

            return $matching->count();
        });

        Log::info('kpi.target_backfilled', [
            'entity_type' => 'kpi_target',
            'entity_id'   => $target->id,
            'considered'  => $records->count(),
            'credited'    => $credited,
        ]);
    }

    /** Only what the criteria and the measure will read. */
    private function relationsNeededBy(KpiTarget $target): array
    {
        $paths     = $target->criteria->pluck('field_path');
        $needsRow  = $target->measure->value_column !== null
            || $paths->contains(fn (string $path) => $path !== 'indexings' && ! str_starts_with($path, 'record.'));

        $relation = match ($target->measure->researchType?->code) {
            'PUBLICATION'     => 'publication',
            'GRANT'           => 'grant',
            'IP_RECORD'       => 'ipRecord',
            'RESEARCH_INCOME' => 'researchIncome',
            'AWARD'           => 'award',
            default           => null,
        };

        return array_values(array_filter([
            $needsRow ? $relation : null,
            $paths->contains('indexings') ? 'publication.indexings.indexing' : null,
        ]));
    }

    /** @param Collection<int, ResearchRecord> $records */
    private function replaceContributions(KpiTarget $target, Collection $records): void
    {
        $assignments = $target->scope_type->value === 'STAFF'
            ? $target->assignments->pluck('id', 'staff_profile_id')
            : collect();

        KpiContribution::where('kpi_target_id', $target->id)
            ->whereNotNull('research_record_id')
            ->delete();

        $records
            ->map(fn (ResearchRecord $record) => [
                'kpi_target_id'      => $target->id,
                'kpi_assignment_id'  => $assignments[$record->owner_staff_profile_id] ?? null,
                'research_record_id' => $record->id,
                'contributed_value'  => $this->contributedValue($target, $record),
                'counted_on'         => $record->effective_date->toDateString(),
                'created_at'         => now(),
                'updated_at'         => now(),
            ])
            ->chunk(500)
            ->each(fn (Collection $rows) => KpiContribution::insert($rows->values()->all()));
    }

    /** Recompute a target's progress from its contributions. */
    public function recomputeTarget(KpiTarget $target): void
    {
        // Every contribution to this target, whether or not it also belongs to
        // an assignment. The assignment rows below are subsets of this total —
        // excluding them here made an assigned target report zero achievement.
        $achieved = (float) KpiContribution::where('kpi_target_id', $target->id)
            ->sum('contributed_value');

        $this->writeProgress($target, null, $achieved);

        foreach ($target->assignments as $assignment) {
            $value = (float) KpiContribution::where('kpi_assignment_id', $assignment->id)
                ->sum('contributed_value');

            $this->writeProgress($target, $assignment, $value);
            $this->settleAssignment($assignment, $value, (float) $target->target_value);
        }
    }

    private function writeProgress(KpiTarget $target, ?KpiAssignment $assignment, float $achieved): void
    {
        $targetValue = (float) $target->target_value;

        KpiProgress::updateOrCreate(
            ['kpi_target_id' => $target->id, 'kpi_assignment_id' => $assignment?->id],
            [
                'achieved_value' => $achieved,
                'target_value'   => $targetValue,
                'percentage'     => $targetValue > 0
                    ? round(min($achieved / $targetValue * 100, 999.99), 2)
                    : 0,
                'computed_at'    => now(),
            ],
        );
    }

    /**
     * Assignment status is derived too, so it reverts if credit is withdrawn.
     *
     * Late means the target was first reached after the deadline. That moment is
     * kept in closed_at: judging by today's date instead would turn every
     * target met on time into 'met late' the first time it was recalculated
     * after its deadline.
     */
    private function settleAssignment(KpiAssignment $assignment, float $achieved, float $targetValue): void
    {
        if ($achieved < $targetValue) {
            $assignment->update([
                'status'    => LocalDate::hasPassed($assignment->deadline) ? 'MISSED' : 'OPEN',
                'closed_at' => null,
            ]);

            return;
        }

        $metAt = $assignment->closed_at ?? now();
        $firstTime = $assignment->closed_at === null;

        $assignment->update([
            'status'    => LocalDate::hasPassed($assignment->deadline, $metAt) ? 'MET_LATE' : 'MET',
            'closed_at' => $metAt,
        ]);

        if ($firstTime && ($userId = $assignment->staffProfile?->user_id)) {
            $this->notifications->kpiMilestone($userId, [
                'assignment_id' => $assignment->id,
                'measure'       => $assignment->target->measure->label,
                'period'        => $assignment->target->period->code,
                'achieved'      => $achieved,
                'target_value'  => $targetValue,
            ]);
        }
    }
}
