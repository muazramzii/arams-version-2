<?php

namespace App\Services\Reporting;

use App\Models\KpiPeriod;
use App\Models\ReportDefinition;
use App\Models\ReportRun;
use App\Models\ResearchRecord;
use App\Models\User;
use App\Services\Analytics\AnalyticsScope;
use App\Services\Audit\AuditLogger;
use App\Support\LocalDate;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Generates a report as a stored artifact.
 *
 * Two rules from the audit are enforced here rather than left to callers:
 * approved data only unless explicitly overridden, and scope applied at
 * generation so the artifact is permanently bound to it. ARAMS 1.0 logged that
 * a report had been produced but kept no artifact, and 52 of its 57 log rows
 * recorded an empty report_type because the code wrote values the ENUM did not
 * contain.
 */
class ReportRunner
{
    /** Formats that actually produce a file today. */
    public const SUPPORTED_FORMATS = ['CSV'];

    public function __construct(private readonly AuditLogger $audit) {}

    public function run(
        ReportDefinition $definition,
        User $user,
        AnalyticsScope $scope,
        array $parameters,
        string $format,
    ): ReportRun {
        if (! in_array($format, self::SUPPORTED_FORMATS, true)) {
            throw new RuntimeException(
                "The {$format} format is not available yet. Use CSV, or export the "
                . 'CSV and convert it.'
            );
        }

        $run = ReportRun::create([
            'report_definition_id' => $definition->id,
            'requested_by'         => $user->id,
            'parameters'           => $parameters,
            'scope_type'           => $scope->level,
            'scope_id'             => $scope->isFaculty()
                ? ($scope->facultyIds[0] ?? null)
                : ($scope->isStaff() ? $scope->staffProfileId : null),
            'format'               => $format,
            'status'               => 'RUNNING',
        ]);

        try {
            $path = sprintf('reports/%d-%s-%s.csv', $run->id, $definition->code, LocalDate::now()->format('Ymd-His'));
            $file = fopen('php://temp/maxmemory:4194304', 'r+');

            $rowCount = $this->writeCsv($file, $definition, $scope, $parameters);

            rewind($file);
            $hash = hash_init('sha256');
            hash_update_stream($hash, $file);

            rewind($file);
            Storage::disk('local')->writeStream($path, $file);
            fclose($file);

            $run->update([
                'status'       => 'READY',
                'row_count'    => $rowCount,
                'file_path'    => $path,
                'file_hash'    => hash_final($hash),
                'generated_at' => now(),
                'expires_at'   => now()->addDays(30),
            ]);

            $this->audit->log(AuditLogger::REPORT_GENERATED, $run, null, [
                'definition' => $definition->code,
                'rows'       => $rowCount,
                'scope'      => $scope->level,
            ]);
        } catch (\Throwable $e) {
            $run->update(['status' => 'FAILED']);

            Log::error('report.failed', [
                'entity_type' => 'report_run',
                'entity_id'   => $run->id,
                'definition'  => $definition->code,
                'exception'   => $e::class,
            ]);

            throw $e;
        }

        return $run->fresh();
    }

    /** The records a report covers, within the requester's scope. */
    private function records(string $code, AnalyticsScope $scope, array $parameters): Builder
    {
        $query = ResearchRecord::query()
            ->when(
                // Approved-only is the default; anything else is deliberate.
                ! ($parameters['include_unvalidated'] ?? false),
                fn (Builder $q) => $q->countable(),
            );

        if ($scope->isStaff()) {
            $query->ownedBy($scope->staffProfileId);
        } elseif ($scope->isFaculty()) {
            $query->whereIn('research_records.attributed_faculty_id', $scope->facultyIds ?: [0]);
        }

        if (! empty($parameters['period_id']) && $period = KpiPeriod::find($parameters['period_id'])) {
            $query->inPeriod($period);
        }

        if (! empty($parameters['faculty_id']) && $scope->canSeeFaculty((int) $parameters['faculty_id'])) {
            $query->where('research_records.attributed_faculty_id', $parameters['faculty_id']);
        }

        $typeCode = match ($code) {
            'PUBLICATIONS'    => 'PUBLICATION',
            'GRANTS'          => 'GRANT',
            'RESEARCH_INCOME' => 'RESEARCH_INCOME',
            'IP'              => 'IP_RECORD',
            'AWARDS'          => 'AWARD',
            default           => null,
        };

        if ($typeCode) {
            $query->whereHas('researchType', fn (Builder $q) => $q->where('code', $typeCode));
        }

        if ($code === 'DATA_QUALITY') {
            $query->where('research_records.effective_date_precision', 'UNKNOWN');
        }

        return $query->orderBy('research_records.effective_date')->orderBy('research_records.id');
    }

    /**
     * Provenance is written into the file itself, so a printed report can be
     * traced back to the query that produced it.
     *
     * One joined query, written row by row. Loading every record as a model and
     * looking up its submission separately took 34 seconds and 16,731 queries
     * at UTHM's size — longer than a web request may run.
     *
     * @param  resource  $file
     */
    private function writeCsv($file, ReportDefinition $definition, AnalyticsScope $scope, array $parameters): int
    {
        $query = $this->records($definition->code, $scope, $parameters);
        $rowCount = (clone $query)->count();

        // Excel reads a file without this mark as Windows-1252 and garbles accents.
        fwrite($file, "\xEF\xBB\xBF");

        fputcsv($file, ['ARAMS 2.0 — ' . $definition->title]);
        fputcsv($file, ['Generated', LocalDate::now()->format('D, j M Y g:i A') . ' (Malaysia time)']);
        fputcsv($file, ['Scope', $scope->level]);
        fputcsv($file, ['Rows', $rowCount]);
        fputcsv($file, ($parameters['include_unvalidated'] ?? false)
            ? ['WARNING', 'Includes records that have NOT been validated.']
            : ['Data', 'Validated (approved) records only']);

        fputcsv($file, []);
        fputcsv($file, ['#', 'Researcher', 'Staff No', 'Faculty', 'Type', 'Title',
            'Effective Date', 'Date Precision', 'Status']);

        $number = 0;

        $rows = $query
            ->leftJoin('staff_profiles', 'staff_profiles.id', '=', 'research_records.owner_staff_profile_id')
            ->leftJoin('faculties', 'faculties.id', '=', 'research_records.attributed_faculty_id')
            ->leftJoin('research_types', 'research_types.id', '=', 'research_records.research_type_id')
            ->leftJoin('submissions', 'submissions.research_record_id', '=', 'research_records.id')
            ->select([
                'staff_profiles.full_name', 'staff_profiles.staff_no',
                'faculties.code as faculty', 'research_types.label as type',
                'research_records.display_title', 'research_records.effective_date',
                'research_records.effective_date_precision', 'submissions.status',
            ])
            ->toBase()
            ->cursor();

        foreach ($rows as $row) {
            fputcsv($file, array_map(self::asText(...), [
                ++$number,
                $row->full_name,
                $row->staff_no,
                $row->faculty,
                $row->type,
                $row->display_title,
                $row->effective_date,
                $row->effective_date_precision,
                $row->status ?? 'NONE',
            ]));
        }

        return $rowCount;
    }

    /**
     * Titles are typed by users. A spreadsheet runs any cell that starts with
     * one of these as a formula, so such a cell is marked as text.
     */
    private static function asText(mixed $value): mixed
    {
        return is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) ? "'" . $value : $value;
    }
}
