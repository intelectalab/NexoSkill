<?php

declare(strict_types=1);

namespace App\Modules\Training\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * El registro de capacitación con los campos del formato de la R.M. 050-2013-TR: datos del empleador, tema, fecha,
 * capacitador, horas y participantes, más el resultado de su evaluación y hasta cuándo les vale.
 * Lo que no se sabe va en null, nunca supuesto. Los documentos de identidad salen solo por aquí: quien llama ya
 * comprobó que esa persona puede ver los informes.
 *
 * @phpstan-type Result 'PASSED'|'FAILED'|'REVIEW'|'NOT_TAKEN'|'NO_EXAM'|'UNKNOWN'
 * @phpstan-type Person array{last_name: string, first_name: string, document: string|null, area: string|null}
 * @phpstan-type Attendee array{last_name: string, first_name: string, document: string|null, area: string|null, date: string, time: string, result: Result, grade: string|null, valid_until: string|null, renewal: 'SOON'|'EXPIRED'|null}
 * @phpstan-type Missing array{last_name: string, first_name: string, document: string|null, area: string|null, result: Result, grade: string|null, percent: int, due_on: string|null}
 * @phpstan-type Session array{course_id: string, title: string, hours: int|null, trainers: list<string>, first_on: string|null, last_on: string|null, attendees: list<Attendee>, missing: list<Missing>}
 * @phpstan-type Employer array{name: string|null, tax_id: string|null, address: string|null, activity: string|null}
 * @phpstan-type Pick array{id: string, title: string}
 */
final readonly class TrainingRecord
{
    public function __construct(private TenantContext $context, private Assignments $assignments, private CourseCompletion $completion, private CourseSeats $seats, private CourseDirectory $directory, private CourseResults $results, private StudentDirectory $people) {}

    /**
     * @param  string  $from  y $to, días en la hora de la institución; los dos entran
     * @return array{employer: Employer, sessions: list<Session>, courses: list<Pick>, areas: list<Pick>}
     */
    public function of(string $from, string $to, ?string $areaId = null, ?string $courseId = null): array
    {
        return $this->context->elevate(function () use ($from, $to, $areaId, $courseId): array {
            $settings = DB::table('tenant_settings')->first(['legal_name', 'tax_id', 'address', 'economic_activity', 'timezone']);
            /** @var list<string> $used */
            $used = DB::table('enrollments')->where('status', 'ACTIVE')->distinct()->pluck('course_id')->all();
            $titles = $this->completion->titles($used);
            uasort($titles, strcoll(...));
            $ids = $courseId === null ? array_keys($titles) : (isset($titles[$courseId]) ? [$courseId] : []);
            /** @var array<string, string> $areas */
            $areas = DB::table('org_areas')->orderByRaw('lower(name)')->pluck('name', 'id')->all();

            return [
                'employer' => ['name' => $settings?->legal_name, 'tax_id' => $settings?->tax_id, 'address' => $settings?->address, 'activity' => $settings?->economic_activity],
                'sessions' => $this->sessions($ids, $titles, $areas, $from, $to, $areaId, is_string($settings?->timezone) ? $settings->timezone : 'America/Lima'),
                'courses' => array_map(fn (string $id): array => ['id' => $id, 'title' => $titles[$id]], array_keys($titles)),
                'areas' => array_map(fn (string $id): array => ['id' => $id, 'title' => $areas[$id]], array_keys($areas)),
            ];
        });
    }

    /**
     * @param  list<string>  $ids
     * @param  array<string, string>  $titles
     * @param  array<string, string>  $areas
     * @return list<Session>
     */
    private function sessions(array $ids, array $titles, array $areas, string $from, string $to, ?string $areaId, string $zone): array
    {
        $progress = $this->completion->of($ids);
        $areaOf = $this->assignments->areas();
        $assigned = [];
        foreach ($this->assignments->all() as $a) {
            $assigned[(string) $a->course_id][] = $a;
        }
        $brochure = $this->seats->brochure($ids);
        /** @var array<string, int|string> $paper las horas que dice su certificado, si el curso no las dice */
        $paper = DB::table('certificate_settings')->whereIn('course_id', $ids)->whereNotNull('hours')->groupBy('course_id')->selectRaw('course_id, max(hours) as hours')->pluck('hours', 'course_id')->all();
        $trainers = $this->trainers($ids);
        $sessions = [];
        foreach ($ids as $id) {
            $local = fn (string $at): Carbon => Carbon::parse($at)->setTimezone($zone);
            $done = $open = [];
            $due = $this->due($assigned[$id] ?? [], $to);
            foreach ($progress[$id] as $person => $p) {
                if ($areaId !== null && ($areaOf[$person] ?? null) !== $areaId) {
                    continue;
                }
                // Quien lo llevó otra vez cuenta en los dos periodos
                foreach (array_filter([$p['done_at'], $p['before_at']]) as $i => $at) {
                    $day = $local($at)->toDateString();
                    $day < $from || $day > $to || $done[] = ['id' => $person, 'at' => $local($at), 'current' => $i === 0 && ! $p['again'], 'last' => $i === 0];
                }
                if (($p['done_at'] === null || $p['again']) && $local($p['enrolled_at'])->toDateString() <= $to) {
                    $open[$person] = $p['percent'];
                }
            }
            $who = array_values(array_unique([...array_column($done, 'id'), ...array_keys($open)]));
            $results = $this->resultsOf($id, $who);
            // Sin terminar, salen quien desaprobó y a quien ya se le pasó el plazo
            $open = array_filter($open, fn (string $person): bool => $results[$person]['result'] === 'FAILED' || isset($due[$person]), ARRAY_FILTER_USE_KEY);
            if ($done === [] && $open === []) {
                continue;
            }
            $names = $this->names(array_values(array_unique([...array_column($done, 'id'), ...array_keys($open)])));
            $expires = $this->expiries($id);
            $attendees = $missing = [];
            foreach ($done as $one) {
                if (! isset($names[$one['id']])) {
                    continue;
                }
                $until = $this->validUntil($assigned[$id] ?? [], $areaOf[$one['id']] ?? null, $one['at']) ?? ($one['last'] && isset($expires[$one['id']]) ? $local($expires[$one['id']])->toDateString() : null);
                $attendees[] = [...$names[$one['id']], 'area' => $areas[$areaOf[$one['id']] ?? ''] ?? null, 'date' => $one['at']->toDateString(), 'time' => $one['at']->format('H:i'),
                    // La nota que hay ahora es de esta vez; la de una anterior ya no se sabe
                    ...($one['current'] ? $results[$one['id']] : ['result' => 'UNKNOWN', 'grade' => null]),
                    'valid_until' => $until, 'renewal' => $one['last'] ? $this->renewal($until) : null];
            }
            foreach ($open as $person => $percent) {
                isset($names[$person]) && $missing[] = [...$names[$person], 'area' => $areas[$areaOf[$person] ?? ''] ?? null, ...$results[$person], 'percent' => $percent, 'due_on' => $due[$person] ?? null];
            }
            $order = fn (array $a, array $b): int => strcoll(mb_strtolower("{$a['last_name']} {$a['first_name']}"), mb_strtolower("{$b['last_name']} {$b['first_name']}"));
            usort($attendees, $order);
            usort($missing, $order);
            $days = array_column($attendees, 'date');
            $hours = $brochure[$id]['hours'] ?? $paper[$id] ?? null;
            $sessions[] = ['course_id' => $id, 'title' => $titles[$id], 'hours' => $hours === null ? null : (int) $hours, 'trainers' => $trainers[$id] ?? [],
                'first_on' => $days === [] ? null : min($days), 'last_on' => $days === [] ? null : max($days), 'attendees' => $attendees, 'missing' => $missing];
        }

        return $sessions;
    }

    /**
     * @param  list<string>  $people
     * @return array<string, array{result: Result, grade: string|null}>
     */
    private function resultsOf(string $courseId, array $people): array
    {
        $exam = $this->results->graded($courseId) !== [];

        return array_map(fn (array $f): array => ['grade' => $f['shown'], 'result' => match (true) {
            ! $exam => 'NO_EXAM',
            $f['passes'] => 'PASSED',
            $f['waiting'] > 0 => 'REVIEW',
            $f['shown'] === null => 'NOT_TAKEN',
            default => 'FAILED',
        }], $this->results->finals($courseId, $people));
    }

    /**
     * A quién se le pasó el plazo dentro del periodo, y cuándo.
     *
     * @param  list<\stdClass>  $assignments
     * @return array<string, string>
     */
    private function due(array $assignments, string $to): array
    {
        $due = [];
        foreach ($this->assignments->standings($assignments) as $standings) {
            foreach ($standings as $s) {
                if ($s['state'] === 'LATE' && $s['due_on'] <= $to) {
                    $due[$s['user_id']] = min($due[$s['user_id']] ?? $s['due_on'], $s['due_on']);
                }
            }
        }

        return $due;
    }

    /** @param list<\stdClass> $assignments */
    private function validUntil(array $assignments, ?string $area, Carbon $at): ?string
    {
        $months = array_map(fn (\stdClass $a): int => (int) $a->renew_months, array_filter($assignments, fn (\stdClass $a): bool => $a->renew_months !== null && ($a->area_id === null || $a->area_id === $area)));

        return $months === [] ? null : Carbon::parse($at->toDateString())->addMonthsNoOverflow(min($months))->toDateString();
    }

    /** @return 'SOON'|'EXPIRED'|null */
    private function renewal(?string $until): ?string
    {
        return match (true) {
            $until === null => null,
            $until < $this->assignments->today() => 'EXPIRED',
            $until <= $this->assignments->today(Assignments::RENEW_BEFORE) => 'SOON',
            default => null,
        };
    }

    /** @return array<string, string> cuándo vence el certificado de cada quien */
    private function expiries(string $courseId): array
    {
        /** @var array<string, string> */
        return DB::table('certificates')->where('course_id', $courseId)->whereNull('revoked_at')->whereNotNull('expires_at')->orderBy('issued_at')->pluck('expires_at', 'student_id')->all();
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, array{last_name: string, first_name: string, document: string|null}>
     */
    private function names(array $ids): array
    {
        $names = [];
        foreach (array_chunk($ids, 1000) as $chunk) {
            foreach (DB::table('users')->whereIn('id', $chunk)->where('status', '<>', 'ERASED')->get(['id', 'last_name', 'first_name', 'document_type', 'document_number']) as $u) {
                $kind = ['CE' => 'CE ', 'PASSPORT' => 'Pasaporte '][$u->document_type] ?? '';
                $names[(string) $u->id] = ['last_name' => (string) $u->last_name, 'first_name' => (string) $u->first_name, 'document' => $u->document_number === null ? null : $kind.$u->document_number];
            }
        }

        return $names;
    }

    /**
     * @param  list<string>  $courseIds
     * @return array<string, list<string>> los nombres de quienes dictan cada curso
     */
    private function trainers(array $courseIds): array
    {
        $byTeacher = $this->directory->teachers($courseIds);
        $names = $this->people->describe(array_keys($byTeacher));
        $trainers = [];
        foreach ($byTeacher as $teacher => $courses) {
            foreach ($courses as $course) {
                isset($names[$teacher]) && $trainers[$course][] = trim("{$names[$teacher]['first_name']} {$names[$teacher]['last_name']}");
            }
        }

        return $trainers;
    }
}
