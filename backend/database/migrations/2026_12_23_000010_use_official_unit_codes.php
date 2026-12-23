<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Use UTHM's own unit codes where they are verified.
 *
 * ARAMS 1.0 invented some. The worst is FKAAS for Applied Sciences: at UTHM
 * that was the old code of the Civil faculty, so a report using it points a
 * reader at the wrong faculty. RMC's reports use FAST, FTK and PPD. The 1.0
 * code is kept so the legacy migration can still match rows by it.
 *
 * CLS and CGSC probably map to PPB and PPUK, but that is not verified, so they
 * stay as they are. See docs/research/UTHM_INSTITUTIONAL_RESEARCH.md.
 */
return new class extends Migration
{
    private const OFFICIAL = ['FKAAS' => 'FAST', 'FKTN' => 'FTK', 'CDS' => 'PPD'];

    public function up(): void
    {
        Schema::table('faculties', function (Blueprint $table) {
            $table->string('legacy_code', 20)->nullable()->unique('uq_faculty_legacy_code')->after('code');
        });

        DB::table('faculties')->update(['legacy_code' => DB::raw('code')]);

        foreach (self::OFFICIAL as $old => $new) {
            DB::table('faculties')->where('code', $old)->update(['code' => $new]);
        }
    }

    public function down(): void
    {
        foreach (self::OFFICIAL as $old => $new) {
            DB::table('faculties')->where('code', $new)->update(['code' => $old]);
        }

        Schema::table('faculties', function (Blueprint $table) {
            $table->dropUnique('uq_faculty_legacy_code');
            $table->dropColumn('legacy_code');
        });
    }
};
