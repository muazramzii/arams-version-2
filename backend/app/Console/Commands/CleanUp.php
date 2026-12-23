<?php

namespace App\Console\Commands;

use App\Models\ReportRun;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * Daily: remove what has expired. Research records, submissions, reviews and
 * the audit trail are never touched here.
 */
class CleanUp extends Command
{
    protected $signature = 'arams:clean-up';

    protected $description = 'Delete expired report files, sign-in tokens and old failed sign-in attempts';

    public function handle(): int
    {
        $files = 0;

        // The run stays as a record that the report was made; only its file goes.
        ReportRun::query()
            ->where('expires_at', '<', now())
            ->whereNotNull('file_path')
            ->chunkById(100, function ($runs) use (&$files) {
                foreach ($runs as $run) {
                    Storage::disk('local')->delete($run->file_path);
                    $run->update(['file_path' => null]);
                    $files++;
                }
            });

        $lifetime = (int) config('sanctum.expiration');
        $tokens = $lifetime > 0
            ? DB::table('personal_access_tokens')->where('created_at', '<', now()->subMinutes($lifetime)->subDay())->delete()
            : 0;

        $attempts = DB::table('login_attempts')->where('attempted_at', '<', now()->subDay())->delete();

        Log::info('system.cleaned_up', compact('files', 'tokens', 'attempts'));
        $this->info("{$files} report files, {$tokens} tokens, {$attempts} sign-in attempts removed.");

        return self::SUCCESS;
    }
}
