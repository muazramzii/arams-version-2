<?php

namespace App\Services\Reporting;

use App\Models\Faculty;
use App\Models\KpiPeriod;
use App\Models\ReportDefinition;
use App\Models\ReportRun;
use App\Models\StaffProfile;
use App\Models\User;
use App\Services\Analytics\AnalyticsScope;
use App\Services\Audit\AuditLogger;
use App\Support\LocalDate;
use Illuminate\Support\Arr;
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

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly ReportContents $contents,
    ) {}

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

        // Keep only what this report applies, so the run never claims a filter
        // that did nothing.
        $parameters = array_filter(
            Arr::only($parameters, ReportContents::options($definition->code)),
        );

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

    /**
     * Provenance is written into the file itself, so a printed report can be
     * traced back to the query that produced it.
     *
     * @param  resource  $file
     */
    private function writeCsv($file, ReportDefinition $definition, AnalyticsScope $scope, array $parameters): int
    {
        [$headings, $rows] = $this->contents->build($definition->code, $scope, $parameters);

        // Written first, because the top of the file says how many rows follow.
        $body = fopen('php://temp/maxmemory:4194304', 'r+');
        $rowCount = 0;

        foreach ($rows as $row) {
            fputcsv($body, array_map(self::asText(...), [++$rowCount, ...$row]));
        }

        // Excel reads a file without this mark as Windows-1252 and garbles accents.
        fwrite($file, "\xEF\xBB\xBF");

        fputcsv($file, ['ARAMS 2.0: ' . $definition->title]);
        fputcsv($file, ['Generated', LocalDate::now()->format('D, j M Y g:i A') . ' (Malaysia time)']);

        foreach ($this->coverage($scope, $parameters) as $line) {
            fputcsv($file, array_map(self::asText(...), $line));
        }

        fputcsv($file, ['Rows', $rowCount]);
        fputcsv($file, $this->contents->basis($definition->code, $parameters));
        fputcsv($file, []);
        fputcsv($file, ['#', ...$headings]);

        rewind($body);
        stream_copy_to_stream($body, $file);
        fclose($body);

        return $rowCount;
    }

    /** Whose research, and when, in words. */
    private function coverage(AnalyticsScope $scope, array $parameters): array
    {
        $facultyId = $parameters['faculty_id'] ?? null;
        $facultyIds = $facultyId && $scope->canSeeFaculty((int) $facultyId) ? [$facultyId] : $scope->facultyIds;
        $staffId = $parameters['staff_id'] ?? ($scope->isStaff() ? $scope->staffProfileId : null);

        $covers = match (true) {
            $staffId !== null => StaffProfile::whereKey($staffId)->value('full_name'),
            $facultyIds !== [] => Faculty::whereIn('id', $facultyIds)->orderBy('code')->pluck('code')->implode(', '),
            default => 'The whole university',
        };

        return [
            ['Covers', $covers],
            ['Period', isset($parameters['period_id'])
                ? KpiPeriod::whereKey($parameters['period_id'])->value('label')
                : 'All time'],
        ];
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
