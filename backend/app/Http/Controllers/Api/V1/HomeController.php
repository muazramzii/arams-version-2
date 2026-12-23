<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Faculty;
use App\Models\ResearchRecord;
use App\Models\Submission;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * What is waiting for this person, across every part of the system.
 *
 * Only things they can act on: a count nobody can do anything about belongs
 * in Analytics, not on the first screen of the day.
 */
class HomeController extends Controller
{
    private const PREVIEW = 5;

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['data' => [
            'mine'       => $user->staffProfile ? $this->own($user) : null,
            'validation' => $user->isTdpp() ? $this->validation($user) : null,
            'oversight'  => $user->isAdmin() ? $this->oversight() : null,
        ]]);
    }

    /** Their own research: every role with a staff profile is a researcher. */
    private function own(User $user): array
    {
        $mine = Submission::query()
            ->where('submitted_by', $user->id)
            ->whereHas('researchRecord');

        return [
            'revisions' => $this->preview((clone $mine)->where('status', 'REVISION_REQUESTED')
                ->with(['reviews' => fn ($q) => $q->reorder()->latest('id')])->oldest('decided_at')),
            'drafts'    => $this->preview((clone $mine)->where('status', 'DRAFT')->latest('updated_at')),
            'by_status' => (clone $mine)->toBase()->groupBy('status')
                ->selectRaw('status, COUNT(*) AS total')->pluck('total', 'status'),
            'undated'   => ResearchRecord::where('owner_staff_profile_id', $user->staffProfile->id)
                ->where('effective_date_precision', 'UNKNOWN')->count(),
        ];
    }

    private function validation(User $user): array
    {
        $facultyIds = $user->staffProfile?->currentAppointments()->pluck('faculty_id')->all() ?? [];

        return [
            'appointed' => $facultyIds !== [],
            'waiting'   => $this->preview(Submission::query()
                ->pendingReview()
                ->whereIn('faculty_id_at_submission', $facultyIds ?: [0])
                // Their own work is somebody else's to judge.
                ->where('submitted_by', '!=', $user->id)
                ->whereHas('researchRecord')
                ->oldest('submitted_at')->oldest('id')),
        ];
    }

    private function oversight(): array
    {
        $pending = Submission::query()->pendingReview()->whereHas('researchRecord');

        return [
            'units_without_tdpp' => Faculty::query()
                ->whereHas('affiliations', fn (Builder $q) => $q->whereNull('valid_to'))
                ->whereDoesntHave('currentLeaders')
                ->withCount(['affiliations as people' => fn (Builder $q) => $q->whereNull('valid_to')])
                ->orderByDesc('people')
                ->get(['id', 'code', 'name'])
                ->map->only(['id', 'code', 'name', 'people']),
            'undated'        => ResearchRecord::where('effective_date_precision', 'UNKNOWN')->count(),
            'waiting'        => (clone $pending)->count(),
            'waiting_since'  => (clone $pending)->oldest('submitted_at')->first()?->submitted_at?->toIso8601String(),
        ];
    }

    private function preview(Builder $query): array
    {
        $total = (clone $query)->count();

        $items = $query
            ->with(['researchRecord.researchType', 'researchRecord.owner:id,full_name'])
            ->limit(self::PREVIEW)
            ->get()
            ->map(fn (Submission $s) => [
                'id'           => $s->id,
                'title'        => $s->researchRecord->display_title,
                'type'         => $s->researchRecord->researchType?->code,
                'author'       => $s->researchRecord->owner?->full_name,
                'status'       => $s->status->value,
                'submitted_at' => $s->submitted_at?->toIso8601String(),
                'remarks'      => $s->relationLoaded('reviews') ? $s->reviews->first()?->remarks : null,
            ]);

        return ['total' => $total, 'items' => $items];
    }
}
