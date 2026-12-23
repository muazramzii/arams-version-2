<?php

namespace App\Http\Controllers;

use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;

abstract class Controller
{
    use AuthorizesRequests;

    private const MAX_PER_PAGE = 100;

    /** Page size from the request, kept within bounds the server chooses. */
    protected function perPage(Request $request, int $default = 25): int
    {
        return max(1, min($request->integer('per_page', $default), self::MAX_PER_PAGE));
    }

    /** A search term for LIKE, with the user's own % and _ taken literally. */
    protected function likeTerm(Request $request, string $key = 'search'): ?string
    {
        $term = trim((string) $request->query($key, ''));

        return $term === '' ? null : '%' . addcslashes($term, '%_\\') . '%';
    }

    /** One page of rows, in the same shape API resources use. */
    protected function page(LengthAwarePaginator $page, callable $present, array $meta = []): JsonResponse
    {
        return response()->json([
            'data' => collect($page->items())->map($present)->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page'    => $page->lastPage(),
                'per_page'     => $page->perPage(),
                'total'        => $page->total(),
                ...$meta,
            ],
        ]);
    }
}
