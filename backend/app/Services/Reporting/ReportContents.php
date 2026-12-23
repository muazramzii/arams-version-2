<?php

namespace App\Services\Reporting;

use App\Enums\SubmissionStatus;
use App\Models\Faculty;
use App\Models\KpiPeriod;
use App\Models\ResearchRecord;
use App\Services\Analytics\AnalyticsScope;
use App\Support\LocalDate;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Database\Query\Expression;
use Illuminate\Support\Facades\DB;

/**
 * What each report says: its columns and its rows, within the scope it was
 * asked for. ReportRunner turns that into a file.
 */
class ReportContents
{
    /** The choices each report understands. Anything else is not applied. */
    private const OPTIONS = [
        'PUBLICATIONS'          => ['period_id', 'faculty_id', 'include_unvalidated'],
        'GRANTS'                => ['period_id', 'faculty_id', 'include_unvalidated'],
        'RESEARCH_INCOME'       => ['period_id', 'faculty_id', 'include_unvalidated'],
        'IP'                    => ['period_id', 'faculty_id', 'include_unvalidated'],
        'AWARDS'                => ['period_id', 'faculty_id', 'include_unvalidated'],
        'HINDEX'                => ['period_id', 'faculty_id'],
        'FACULTY_PERFORMANCE'   => ['period_id', 'faculty_id'],
        'INSTITUTIONAL_SUMMARY' => ['period_id'],
        'LECTURER_PROFILE'      => ['period_id', 'staff_id', 'include_unvalidated'],
        'KPI_ACHIEVEMENT'       => ['period_id', 'faculty_id'],
        'VALIDATION_BACKLOG'    => ['faculty_id'],
        'DATA_QUALITY'          => ['faculty_id'],
    ];

    /** The faculty a person belongs to today, as StaffProfile::currentFacultyId() has it. */
    private const HOME_FACULTY = '(select sa.faculty_id from staff_affiliations sa
        where sa.staff_profile_id = staff_profiles.id and sa.is_primary = 1
        and sa.valid_from <= curdate() and (sa.valid_to is null or sa.valid_to >= curdate())
        order by sa.valid_from desc limit 1)';

    /** @return list<string> */
    public static function options(string $code): array
    {
        return self::OPTIONS[$code] ?? [];
    }

    /** Says what the figures rest on, for the top of the file. */
    public function basis(string $code, array $parameters): array
    {
        return match (true) {
            $code === 'HINDEX' => ['Data', 'Latest recorded values. The H-index is not part of validation.'],
            $code === 'VALIDATION_BACKLOG' => ['Data', 'Submissions waiting for a decision'],
            $code === 'DATA_QUALITY' => ['Data', 'Records that are submitted or approved'],
            (bool) ($parameters['include_unvalidated'] ?? false) => ['WARNING', 'Includes records that have NOT been validated.'],
            default => ['Data', 'Validated (approved) records only'],
        };
    }

    /**
     * @return array{0: list<string>, 1: iterable<array<int, mixed>>}
     */
    public function build(string $code, AnalyticsScope $scope, array $parameters): array
    {
        $period = empty($parameters['period_id']) ? null : KpiPeriod::find($parameters['period_id']);
        $facultyIds = $this->facultyIds($scope, $parameters);

        return match ($code) {
            'HINDEX'                => $this->hindex($scope, $facultyIds, $period),
            'KPI_ACHIEVEMENT'       => $this->kpiAchievement($scope, $facultyIds, $period),
            'FACULTY_PERFORMANCE'   => $this->performance($facultyIds, $period, withTotal: false),
            'INSTITUTIONAL_SUMMARY' => $this->performance($facultyIds, $period, withTotal: true),
            'VALIDATION_BACKLOG'    => $this->backlog($facultyIds),
            'DATA_QUALITY'          => $this->dataQuality($facultyIds),
            default                 => $this->recordList($code, $scope, $facultyIds, $period, $parameters),
        };
    }

    /** The faculties covered, or null for all of them. */
    private function facultyIds(AnalyticsScope $scope, array $parameters): ?array
    {
        $chosen = (int) ($parameters['faculty_id'] ?? 0);

        if ($chosen && $scope->canSeeFaculty($chosen)) {
            return [$chosen];
        }

        return $scope->isInstitution() ? null : $scope->facultyIds;
    }

    // ── Lists of records ────────────────────────────────────────────────

    private function recordList(string $code, AnalyticsScope $scope, ?array $facultyIds, ?KpiPeriod $period, array $parameters): array
    {
        $ownerId = match (true) {
            $scope->isStaff() => $scope->staffProfileId,
            $code === 'LECTURER_PROFILE' => $parameters['staff_id'] ?? $scope->staffProfileId,
            default => null,
        };
        $isOwn = $ownerId !== null && (int) $ownerId === $scope->staffProfileId;

        $query = ResearchRecord::query()
            ->join('submissions', 'submissions.research_record_id', '=', 'research_records.id')
            ->join('research_types', 'research_types.id', '=', 'research_records.research_type_id')
            ->join('staff_profiles', 'staff_profiles.id', '=', 'research_records.owner_staff_profile_id')
            ->when($period, fn (Builder $q) => $q->inPeriod($period))
            ->when($ownerId || $scope->isStaff(), fn (Builder $q) => $q->ownedBy((int) $ownerId));

        $faculty = 'research_records.attributed_faculty_id';

        if ($parameters['include_unvalidated'] ?? false) {
            // A faculty is attributed on approval. Until then, the one that
            // received the submission stands in for it.
            $faculty = new Expression("(case when submissions.status = 'APPROVED'
                then research_records.attributed_faculty_id else submissions.faculty_id_at_submission end)");

            $query->whereIn('submissions.status', array_filter([
                SubmissionStatus::Approved->value,
                SubmissionStatus::Submitted->value,
                SubmissionStatus::UnderReview->value,
                SubmissionStatus::RevisionRequested->value,
                $isOwn ? SubmissionStatus::Draft->value : null,
            ]));
        } else {
            $query->countable();
        }

        // A person's own profile follows them through every faculty they served.
        if ($facultyIds !== null && ! $isOwn) {
            $query->whereIn($faculty, $facultyIds ?: [0]);
        }

        $query->leftJoin('faculties', 'faculties.id', '=', $faculty);

        [$type, $columns] = $this->typeColumns($code, $query);

        if ($type) {
            $query->where('research_types.code', $type);
        }

        return $this->table($query->orderBy('research_records.effective_date')->orderBy('research_records.id')->toBase(), [
            'Researcher'     => 'staff_profiles.full_name',
            'Staff No'       => 'staff_profiles.staff_no',
            'Faculty'        => 'faculties.code',
            'Title'          => 'research_records.display_title',
            ...$columns,
            'Effective Date' => 'research_records.effective_date',
            'Date Precision' => 'research_records.effective_date_precision',
            'Status'         => 'submissions.status',
        ]);
    }

    /** @return array{0: ?string, 1: array<string, string|Expression>} */
    private function typeColumns(string $code, Builder $query): array
    {
        $yesNo = fn (string $column) => new Expression("if({$column}, 'Yes', 'No')");
        $detail = fn (string $table) => $query->leftJoin($table, "{$table}.research_record_id", '=', 'research_records.id');
        $label = fn (string $table, string $key) => $query->leftJoin($table, "{$table}.id", '=', $key);

        switch ($code) {
            case 'PUBLICATIONS':
                $detail('publications');
                $label('publication_types', 'publications.publication_type_id');

                return ['PUBLICATION', [
                    'Publication Type' => 'publication_types.label',
                    'Journal'          => 'publications.journal_name',
                    'Year'             => 'publications.pub_year',
                    'Quartile'         => 'publications.quartile',
                    'Indexing'         => new Expression("(select group_concat(i.label order by i.label separator '; ')
                        from publication_indexings pi join indexings i on i.id = pi.indexing_id
                        where pi.research_record_id = research_records.id)"),
                    'DOI'              => 'publications.doi',
                    'National Collaboration'      => $yesNo('publications.national_collaboration'),
                    'International Collaboration' => $yesNo('publications.international_collaboration'),
                    'Industry Collaboration'      => $yesNo('publications.industries_collaboration'),
                    'Student Author'              => $yesNo('publications.student_author'),
                ]];

            case 'GRANTS':
                $detail('grants');
                $label('grant_projects', 'grants.grant_project_id');
                $label('grant_roles', 'grants.grant_role_id');
                $label('grant_levels', 'grant_projects.grant_level_id');
                $label('grant_categories', 'grant_projects.grant_category_id');
                $label('funders', 'grant_projects.funder_id');

                return ['GRANT', [
                    'Grant Code'             => 'grant_projects.grant_code',
                    'Role'                   => 'grant_roles.label',
                    'Level'                  => 'grant_levels.label',
                    'Category'               => 'grant_categories.label',
                    'Funder'                 => 'funders.label',
                    'Allocated Amount (RM)'  => 'grants.allocated_amount',
                    // The same on every participant's row, so it must not be summed.
                    'Whole Grant Total (RM)' => 'grant_projects.total_amount',
                    'Start Date'             => 'grant_projects.start_date',
                    'End Date'               => 'grant_projects.end_date',
                ]];

            case 'RESEARCH_INCOME':
                $detail('research_incomes');
                $label('income_categories', 'research_incomes.income_category_id');
                $label('grant_projects', 'research_incomes.grant_project_id');

                return ['RESEARCH_INCOME', [
                    'Category'    => 'income_categories.label',
                    'Source'      => 'research_incomes.source_name',
                    'Amount (RM)' => 'research_incomes.amount',
                    'Year'        => 'research_incomes.year_received',
                    'From Grant'  => 'grant_projects.grant_code',
                ]];

            case 'IP':
                $detail('ip_records');
                $label('ip_types', 'ip_records.ip_type_id');
                $label('ip_registration_statuses', 'ip_records.ip_registration_status_id');
                $label('countries', 'ip_records.country_id');

                return ['IP_RECORD', [
                    'IP Type'      => 'ip_types.label',
                    'Registration' => 'ip_registration_statuses.label',
                    'IP Number'    => 'ip_records.ip_number',
                    'Country'      => 'countries.label',
                    'Filing Date'  => 'ip_records.filing_date',
                    'Grant Date'   => 'ip_records.grant_date',
                ]];

            case 'AWARDS':
                $detail('awards');
                $label('award_types', 'awards.award_type_id');
                $label('award_levels', 'awards.award_level_id');

                return ['AWARD', [
                    'Award Type' => 'award_types.label',
                    'Level'      => 'award_levels.label',
                    'Organiser'  => 'awards.organiser',
                    'Year'       => 'awards.award_year',
                ]];

            default:
                $detail('publications');
                $detail('grants');
                $detail('research_incomes');
                $detail('ip_records');
                $detail('awards');
                $label('grant_projects', 'grants.grant_project_id');

                return [null, [
                    'Type'    => 'research_types.label',
                    'Details' => new Expression('coalesce(publications.journal_name, grant_projects.grant_code,
                        research_incomes.source_name, ip_records.ip_number, awards.organiser)'),
                    'Amount (RM)' => new Expression('coalesce(grants.allocated_amount, research_incomes.amount)'),
                ]];
        }
    }

    // ── People ──────────────────────────────────────────────────────────

    /** Live staff, with today's faculty joined, limited to who may be seen. */
    private function people(QueryBuilder $query, AnalyticsScope $scope, ?array $facultyIds): QueryBuilder
    {
        return $query
            ->whereNull('staff_profiles.deleted_at')
            ->leftJoin('faculties', 'faculties.id', '=', new Expression(self::HOME_FACULTY))
            ->when($scope->isStaff(), fn ($q) => $q->where('staff_profiles.id', $scope->staffProfileId))
            ->when(
                ! $scope->isStaff() && $facultyIds !== null,
                fn ($q) => $q->whereIn('faculties.id', $facultyIds ?: [0]),
            );
    }

    private function hindex(AnalyticsScope $scope, ?array $facultyIds, ?KpiPeriod $period): array
    {
        $query = DB::table('hindex_snapshots')
            ->join('staff_profiles', 'staff_profiles.id', '=', 'hindex_snapshots.staff_profile_id')
            ->join('metric_sources', 'metric_sources.id', '=', 'hindex_snapshots.metric_source_id')
            ->whereNull('hindex_snapshots.deleted_at')
            ->when($period, fn ($q) => $q->where('hindex_snapshots.record_year', '<=', $period->end_date->year))
            // The latest, not the highest: an H-index can be corrected downwards.
            ->whereNotExists(fn ($q) => $q->from('hindex_snapshots as later')
                ->whereColumn('later.staff_profile_id', 'hindex_snapshots.staff_profile_id')
                ->whereColumn('later.metric_source_id', 'hindex_snapshots.metric_source_id')
                ->whereColumn('later.record_year', '>', 'hindex_snapshots.record_year')
                ->whereNull('later.deleted_at')
                ->when($period, fn ($q) => $q->where('later.record_year', '<=', $period->end_date->year)));

        return $this->table(
            $this->people($query, $scope, $facultyIds)
                ->orderBy('staff_profiles.full_name')->orderBy('hindex_snapshots.id'),
            [
                'Researcher' => 'staff_profiles.full_name',
                'Staff No'   => 'staff_profiles.staff_no',
                'Faculty'    => 'faculties.code',
                'Source'     => 'metric_sources.label',
                'Year'       => 'hindex_snapshots.record_year',
                'H-Index'    => 'hindex_snapshots.hindex_value',
                'Citations'  => 'hindex_snapshots.citation_count',
                'Documents'  => 'hindex_snapshots.document_count',
            ],
        );
    }

    private function kpiAchievement(AnalyticsScope $scope, ?array $facultyIds, ?KpiPeriod $period): array
    {
        $query = $this->assignments($period)
            ->join('kpi_periods', 'kpi_periods.id', '=', 'kpi_targets.kpi_period_id')
            ->join('kpi_measures', 'kpi_measures.id', '=', 'kpi_targets.kpi_measure_id')
            ->leftJoin('kpi_progress', 'kpi_progress.kpi_assignment_id', '=', 'kpi_assignments.id');

        return $this->table(
            $this->people($query, $scope, $facultyIds)
                ->orderBy('kpi_periods.start_date')->orderBy('staff_profiles.full_name')->orderBy('kpi_assignments.id'),
            [
                'Period'      => 'kpi_periods.label',
                'Researcher'  => 'staff_profiles.full_name',
                'Staff No'    => 'staff_profiles.staff_no',
                'Faculty'     => 'faculties.code',
                'Measure'     => 'kpi_measures.label',
                'Description' => 'kpi_targets.description',
                'Target'      => 'kpi_targets.target_value',
                'Achieved'    => new Expression('coalesce(kpi_progress.achieved_value, 0)'),
                'Percent'     => new Expression('coalesce(kpi_progress.percentage, 0)'),
                'Status'      => 'kpi_assignments.status',
                'Deadline'    => 'kpi_assignments.deadline',
                'Counted Records' => new Expression("(select group_concat(r.display_title order by c.counted_on, c.id separator '; ')
                    from kpi_contributions c join research_records r on r.id = c.research_record_id
                    where c.kpi_assignment_id = kpi_assignments.id)"),
            ],
        );
    }

    private function assignments(?KpiPeriod $period): QueryBuilder
    {
        return DB::table('kpi_assignments')
            ->join('kpi_targets', 'kpi_targets.id', '=', 'kpi_assignments.kpi_target_id')
            ->join('staff_profiles', 'staff_profiles.id', '=', 'kpi_assignments.staff_profile_id')
            ->where('kpi_assignments.status', '!=', 'CANCELLED')
            ->when($period, fn ($q) => $q->where('kpi_targets.kpi_period_id', $period->id));
    }

    // ── Faculties ───────────────────────────────────────────────────────

    /** One row for each faculty. Research counts where it was attributed. */
    private function performance(?array $facultyIds, ?KpiPeriod $period, bool $withTotal): array
    {
        $output = ResearchRecord::query()->countable()
            ->when($period, fn (Builder $q) => $q->inPeriod($period))
            ->join('research_types', 'research_types.id', '=', 'research_records.research_type_id')
            ->leftJoin('grants', 'grants.research_record_id', '=', 'research_records.id')
            ->leftJoin('research_incomes', 'research_incomes.research_record_id', '=', 'research_records.id')
            ->groupBy('research_records.attributed_faculty_id')
            ->toBase()
            ->selectRaw("coalesce(research_records.attributed_faculty_id, 0) as faculty_id,
                sum(research_types.code = 'PUBLICATION') as publications,
                sum(research_types.code = 'GRANT') as grants,
                coalesce(sum(grants.allocated_amount), 0) as grant_amount,
                sum(research_types.code = 'IP_RECORD') as ip,
                sum(research_types.code = 'AWARD') as awards,
                coalesce(sum(research_incomes.amount), 0) as income")
            ->get()->keyBy('faculty_id');

        $people = DB::table('staff_profiles')
            ->whereNull('deleted_at')->where('is_archived', false)
            ->selectRaw(self::HOME_FACULTY . ' as faculty_id, count(*) as total')
            ->groupBy('faculty_id')->pluck('total', 'faculty_id');

        $kpi = $this->assignments($period)
            ->whereNull('staff_profiles.deleted_at')
            ->selectRaw(self::HOME_FACULTY . " as faculty_id, count(*) as total,
                sum(kpi_assignments.status in ('MET', 'MET_LATE')) as met")
            ->groupBy('faculty_id')->get()->keyBy('faculty_id');

        $row = fn (string $code, string $name, int $id) => [
            $code,
            $name,
            (int) ($people[$id] ?? 0),
            (int) ($output[$id]->publications ?? 0),
            (int) ($output[$id]->grants ?? 0),
            (float) ($output[$id]->grant_amount ?? 0),
            (int) ($output[$id]->ip ?? 0),
            (int) ($output[$id]->awards ?? 0),
            (float) ($output[$id]->income ?? 0),
            (int) ($kpi[$id]->total ?? 0),
            (int) ($kpi[$id]->met ?? 0),
        ];

        $rows = Faculty::query()
            ->when($facultyIds !== null, fn ($q) => $q->whereIn('id', $facultyIds ?: [0]))
            ->orderBy('code')->get()
            ->map(fn (Faculty $faculty) => $row($faculty->code, $faculty->name, $faculty->id));

        if ($withTotal) {
            if (isset($output[0])) {
                $rows->push($row('', 'No faculty recorded', 0));
            }

            $rows->push(['TOTAL', 'All faculties',
                ...array_map(fn (int $column) => $rows->sum($column), range(2, 10))]);
        }

        return [['Faculty', 'Name', 'Researchers', 'Publications', 'Grants', 'Grant Amount (RM)',
            'Intellectual Property', 'Awards', 'Research Income (RM)', 'KPI Targets Set', 'KPI Targets Met'], $rows];
    }

    // ── Administration ──────────────────────────────────────────────────

    private function backlog(?array $facultyIds): array
    {
        $today = LocalDate::today();

        $query = DB::table('submissions')
            ->join('research_records', 'research_records.id', '=', 'submissions.research_record_id')
            ->join('research_types', 'research_types.id', '=', 'research_records.research_type_id')
            ->join('staff_profiles', 'staff_profiles.id', '=', 'research_records.owner_staff_profile_id')
            ->leftJoin('faculties', 'faculties.id', '=', 'submissions.faculty_id_at_submission')
            ->whereNull('research_records.deleted_at')
            ->whereIn('submissions.status', [SubmissionStatus::Submitted->value, SubmissionStatus::UnderReview->value])
            ->when($facultyIds !== null, fn ($q) => $q->whereIn('faculties.id', $facultyIds ?: [0]))
            ->orderBy('submissions.submitted_at')->orderBy('submissions.id');

        // Times are stored in UTC; a day in the backlog is a Malaysian one.
        $submittedOn = 'date(date_add(submissions.submitted_at, interval 8 hour))';

        return $this->table($query, [
            'Faculty'      => 'faculties.code',
            'TDPP in Post' => new Expression("if(exists(select 1 from faculty_leaders l
                where l.faculty_id = faculties.id and l.appointment = 'TDPP'
                and l.valid_from <= '{$today}' and (l.valid_to is null or l.valid_to >= '{$today}')), 'Yes', 'No')"),
            'Researcher'   => 'staff_profiles.full_name',
            'Staff No'     => 'staff_profiles.staff_no',
            'Type'         => 'research_types.label',
            'Title'        => 'research_records.display_title',
            'Submitted On' => new Expression($submittedOn),
            'Days Waiting' => new Expression("datediff('{$today}', {$submittedOn})"),
            'Status'       => 'submissions.status',
        ]);
    }

    /** One row for each problem, so a record with two problems has two rows. */
    private function dataQuality(?array $facultyIds): array
    {
        $faculty = new Expression('coalesce(research_records.attributed_faculty_id, submissions.faculty_id_at_submission)');

        $problem = fn (string $text) => DB::table('research_records')
            ->join('submissions', 'submissions.research_record_id', '=', 'research_records.id')
            ->join('research_types', 'research_types.id', '=', 'research_records.research_type_id')
            ->join('staff_profiles', 'staff_profiles.id', '=', 'research_records.owner_staff_profile_id')
            ->leftJoin('faculties', 'faculties.id', '=', $faculty)
            ->whereNull('research_records.deleted_at')
            ->whereIn('submissions.status', [
                SubmissionStatus::Approved->value,
                SubmissionStatus::Submitted->value,
                SubmissionStatus::UnderReview->value,
                SubmissionStatus::RevisionRequested->value,
            ])
            ->when($facultyIds !== null, fn ($q) => $q->whereIn('faculties.id', $facultyIds ?: [0]))
            ->selectRaw('? as problem', [$text])
            ->addSelect([
                'staff_profiles.full_name', 'staff_profiles.staff_no', 'faculties.code as faculty',
                'research_types.label as type', 'research_records.display_title', 'submissions.status',
                'research_records.id as record_id',
            ]);

        $undated = $problem('No date, so it counts in no period')
            ->where('research_records.effective_date_precision', 'UNKNOWN');

        $noDoi = $problem('Publication without a DOI')
            ->join('publications', 'publications.research_record_id', '=', 'research_records.id')
            ->where(fn ($q) => $q->whereNull('publications.doi')->orWhere('publications.doi', ''));

        $repeated = $problem('Same researcher, type, title and date as another record')
            ->whereExists(fn ($q) => $q->from('research_records as other')
                ->whereColumn('other.owner_staff_profile_id', 'research_records.owner_staff_profile_id')
                ->whereColumn('other.research_type_id', 'research_records.research_type_id')
                ->whereColumn('other.display_title', 'research_records.display_title')
                ->whereColumn('other.effective_date', '<=>', 'research_records.effective_date')
                ->whereColumn('other.id', '!=', 'research_records.id')
                ->whereNull('other.deleted_at'));

        $rows = $undated->unionAll($noDoi)->unionAll($repeated)
            ->orderBy('problem')->orderBy('full_name')->orderBy('record_id')
            ->cursor()
            ->map(fn (object $row) => array_values((array) $row));

        return [['Problem', 'Researcher', 'Staff No', 'Faculty', 'Type', 'Title', 'Status', 'Record'], $rows];
    }

    /**
     * Rows are read as they are written. Loading every record as a model took
     * 34 seconds and 16,731 queries at UTHM's size.
     *
     * @param  array<string, string|Expression>  $columns  heading => column
     */
    private function table(QueryBuilder $query, array $columns): array
    {
        // Numbered names, because two tables may both call a column "label".
        foreach (array_values($columns) as $i => $column) {
            $query->addSelect($column instanceof Expression
                ? new Expression($column->getValue($query->getGrammar()) . " as c{$i}")
                : "{$column} as c{$i}");
        }

        return [array_keys($columns), $query->cursor()->map(fn (object $row) => array_values((array) $row))];
    }
}
