<?php

namespace App\Services\Research;

use App\Models\Award;
use App\Models\Grant;
use App\Models\IpRecord;
use App\Models\Publication;
use App\Models\ResearchIncome;
use App\Models\ResearchRecord;
use Illuminate\Support\Facades\DB;

/**
 * A record's particulars as labelled facts, in the order a reviewer checks them.
 *
 * A TDPP used to approve on the title alone: the screen never showed the
 * journal, DOI, quartile or indexing they were being asked to vouch for.
 */
class RecordFacts
{
    /** @return array<int, array{label: string, value: string, href?: string}> */
    public function for(ResearchRecord $record): array
    {
        $detail = $record->detail();

        $facts = match (true) {
            $detail instanceof Publication    => $this->publication($detail),
            $detail instanceof Grant          => $this->grant($detail),
            $detail instanceof IpRecord       => $this->ip($detail),
            $detail instanceof ResearchIncome => $this->income($detail),
            $detail instanceof Award          => $this->award($detail),
            default                           => [],
        };

        // Missing particulars are shown as missing: that is part of the review.
        return array_map(fn (array $fact) => [
            'label' => $fact[0],
            'value' => $fact[1] === null || $fact[1] === '' ? null : (string) $fact[1],
            'href'  => $fact[2] ?? null,
        ], $facts);
    }

    /** What an edit form needs that is not a column on the subtype row. */
    public function editable(ResearchRecord $record): array
    {
        $detail = $record->detail();

        return array_merge($detail?->toArray() ?? [], ['title' => $record->display_title], match (true) {
            $detail instanceof Publication => [
                'indexing_ids' => $detail->indexings->pluck('indexing_id')->all(),
            ],
            $detail instanceof Grant, $detail instanceof ResearchIncome => [
                'grant_project' => $this->project($detail instanceof Grant ? $detail->project : $detail->grantProject),
            ],
            default => [],
        });
    }

    private function publication(Publication $p): array
    {
        $collaboration = array_keys(array_filter([
            'National'      => $p->national_collaboration,
            'International' => $p->international_collaboration,
            'Industry'      => $p->industries_collaboration,
        ]));

        return [
            ['Published in', $p->journal_name],
            ['Type', $p->publicationType?->label],
            ['Year', $p->pub_year],
            ['Volume, issue, pages', implode(', ', array_filter([$p->volume, $p->issue, $p->pages]))],
            ['Indexed in', $p->indexings->map(fn ($i) => $i->indexing?->label)->filter()->implode(', ')],
            ['Quartile', $p->quartile === 'N/A' ? 'Not ranked' : $p->quartile],
            ['DOI', $p->doi, $p->doi ? 'https://doi.org/' . rawurlencode($p->doi) : null],
            ['ISSN', $p->issn],
            ['Author role', $p->authorRole?->label],
            ['Collaboration', implode(', ', $collaboration) ?: 'None declared'],
        ];
    }

    private function grant(Grant $g): array
    {
        $project = $g->project;

        return [
            ['Grant code', $project?->grant_code],
            ['Funder', $project?->funder?->label],
            ['Level', $project?->level?->label],
            ['Role', $g->role?->label],
            ['Grant total', $this->ringgit($project?->total_amount)],
            ['Researcher’s allocation', $this->ringgit($g->allocated_amount)],
            ['Starts', $project?->start_date?->format('j M Y')],
            ['Ends', $project?->end_date?->format('j M Y')],
        ];
    }

    private function ip(IpRecord $ip): array
    {
        return [
            ['Type', $ip->ipType?->label],
            ['Status', DB::table('ip_registration_statuses')->where('id', $ip->ip_registration_status_id)->value('label')],
            ['Registration number', $ip->ip_number],
            ['Filed', $ip->filing_date?->format('j M Y')],
            ['Granted', $ip->grant_date?->format('j M Y')],
        ];
    }

    private function income(ResearchIncome $i): array
    {
        return [
            ['Source', $i->source_name],
            ['Category', $i->category?->label],
            ['Amount', $this->ringgit($i->amount)],
            ['Year received', $i->year_received],
            ['Received on', $i->received_on?->format('j M Y')],
            ['From grant', $i->grantProject?->grant_code],
        ];
    }

    private function award(Award $a): array
    {
        return [
            ['Type', $a->awardType?->label],
            ['Level', $a->level?->label],
            ['Organiser', $a->organiser],
            ['Year', $a->award_year],
        ];
    }

    private function project($project): ?array
    {
        return $project ? [
            'id'               => $project->id,
            'grant_code'       => $project->grant_code,
            'title'            => $project->title,
            'participants'     => [],
            'needs_start_date' => $project->start_date === null,
        ] : null;
    }

    private function ringgit(mixed $amount): ?string
    {
        return $amount === null ? null : 'RM ' . number_format((float) $amount, 2);
    }
}
