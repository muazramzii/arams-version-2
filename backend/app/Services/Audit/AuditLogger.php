<?php

namespace App\Services\Audit;

use App\Models\AuditEvent;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Request;
use Illuminate\Support\Str;

/**
 * Single entry point for the audit trail.
 *
 * ARAMS 1.0 wrote audit rows from whichever controller remembered to, using
 * free-text action strings — hence the typo 'Rejectd Submission', and hence
 * 7 audit rows covering Research_Data against 272 approvals. Emitting from
 * the service layer instead means coverage follows significance.
 */
class AuditLogger
{
    // Workflow
    public const SUBMITTED           = 'submission.submitted';
    public const WITHDRAWN           = 'submission.withdrawn';
    public const CLAIMED             = 'submission.claimed';
    public const RELEASED            = 'submission.released';
    public const APPROVED            = 'submission.approved';
    public const REJECTED            = 'submission.rejected';
    public const REVISION_REQUESTED  = 'submission.revision_requested';
    public const RESUBMITTED         = 'submission.resubmitted';
    public const SUPERSEDED          = 'submission.superseded';

    // Data correction
    public const RECORD_CREATED      = 'research_record.created';
    public const RECORD_UPDATED      = 'research_record.updated';
    public const RECORD_DELETED      = 'research_record.deleted';
    public const RECORD_RESTORED     = 'research_record.restored';

    // Identity and organisation
    public const LOGIN               = 'auth.login';
    public const LOGIN_FAILED        = 'auth.login_failed';
    public const LOGOUT              = 'auth.logout';
    public const PASSWORD_CHANGED    = 'auth.password_changed';
    public const PASSWORD_RESET      = 'auth.password_reset';
    public const USER_ACTIVATED      = 'user.activated';
    public const USER_DEACTIVATED    = 'user.deactivated';
    public const FACULTY_TRANSFER    = 'staff.faculty_transferred';
    public const APPOINTMENT_CREATED = 'faculty_leader.appointed';
    public const APPOINTMENT_ENDED   = 'faculty_leader.ended';

    // KPI and reporting
    public const KPI_TARGET_SET      = 'kpi.target_set';
    public const KPI_ASSIGNED        = 'kpi.assigned';
    public const KPI_UNASSIGNED      = 'kpi.unassigned';
    public const REPORT_GENERATED    = 'report.generated';
    public const REPORT_DOWNLOADED   = 'report.downloaded';

    /**
     * Context safe to copy into the operational log. Everything else — remarks,
     * names, email addresses, before/after values — stays in the audit table,
     * which has access control; log files usually do not.
     */
    private const LOGGABLE_CONTEXT = [
        'revision', 'faculty_id', 'definition', 'rows', 'scope',
        'kpi_target_id', 'kpi_measure_id', 'kpi_period_id', 'scope_type',
    ];

    public function log(
        string $action,
        ?Model $subject = null,
        ?array $changes = null,
        ?array $context = null,
    ): AuditEvent {
        $user = Auth::user();

        $event = AuditEvent::create([
            'actor_user_id'  => $user?->id,
            'actor_role'     => $user?->role?->value,
            'action'         => $action,
            'auditable_type' => $subject ? $subject::class : null,
            'auditable_id'   => $subject?->getKey(),
            'changes'        => $changes,
            'context'        => $context,
            'ip_address'     => Request::ip(),
            'user_agent'     => substr((string) Request::userAgent(), 0, 255),
        ]);

        $this->writeOperationalLog($event, $context ?? []);

        return $event;
    }

    /**
     * One structured line per business event.
     *
     * The audit table answers "who did what to this record" for years; this
     * line answers "what was the system doing at 14:03" next to errors and
     * slow requests. Written after commit, so a rolled-back action never
     * appears to have happened.
     */
    private function writeOperationalLog(AuditEvent $event, array $context): void
    {
        $line = array_filter([
            'actor_id'    => $event->actor_user_id,
            'actor_role'  => $event->actor_role,
            'entity_type' => $event->auditable_type
                ? Str::snake(class_basename($event->auditable_type))
                : null,
            'entity_id'   => $event->auditable_id,
            ...array_intersect_key($context, array_flip(self::LOGGABLE_CONTEXT)),
        ], fn ($value) => $value !== null);

        DB::afterCommit(fn () => Log::info($event->action, $line));
    }

    /**
     * Log an update with before/after values — the thing 1.0 never captured,
     * which is why an Admin edit to an approved record left no trace of what
     * had actually changed.
     */
    public function logChange(string $action, Model $subject, array $before, array $after): AuditEvent
    {
        $diff = [];

        foreach ($after as $key => $newValue) {
            $oldValue = $before[$key] ?? null;

            if ($oldValue != $newValue) {
                $diff[$key] = ['from' => $oldValue, 'to' => $newValue];
            }
        }

        return $this->log($action, $subject, $diff ?: null);
    }
}
