<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/**
 * Cuándo se recuerda algo. La institución elige los momentos y qué se avisa; cada docente puede apagarlo en su curso.
 *
 * @phpstan-type Kind 'DUE'|'PATH'|'TEACHER'|'WEEK'
 */
final readonly class ReminderRules
{
    /** Tres días y un día antes. */
    public const array HOURS = [72, 24];

    /** Los momentos que se ofrecen. */
    public const array CHOICES = [168, 72, 48, 24];

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private AuditTrail $audit) {}

    /** @return array{hours: list<int>, due: bool, path: bool, teacher: bool, week: bool} */
    public function show(): array
    {
        $rules = $this->load();

        return ['hours' => $rules['']['DUE']['hours'] ?? self::HOURS, 'due' => $rules['']['DUE']['on'] ?? true, 'path' => $rules['']['PATH']['on'] ?? true, 'teacher' => $rules['']['TEACHER']['on'] ?? true, 'week' => $rules['']['WEEK']['on'] ?? true];
    }

    /**
     * @param  list<int>  $hours
     * @param  array{due: bool, path: bool, teacher: bool, week: bool}  $on
     */
    public function save(array $hours, array $on): void
    {
        rsort($hours);
        DB::transaction(function () use ($hours, $on): void {
            foreach (['DUE' => $on['due'], 'PATH' => $on['path'], 'TEACHER' => $on['teacher'], 'WEEK' => $on['week']] as $kind => $enabled) {
                $this->store(null, $kind, $enabled, $hours);
            }
            $this->audit->note('institution.reminders_changed', 'institution', null, []);
        });
    }

    /** ¿Se recuerda en este curso lo que está por cerrar? */
    public function inCourse(string $courseId): bool
    {
        $this->courses->authorize($courseId);

        return $this->load()[$courseId]['DUE']['on'] ?? true;
    }

    public function turn(string $courseId, bool $on): void
    {
        $this->courses->authorize($courseId);
        DB::transaction(function () use ($courseId, $on): void {
            // Encendido es lo de siempre: rige lo que elija la institución, también si después lo cambia
            $on ? DB::table('reminder_rules')->where('course_id', $courseId)->where('kind', 'DUE')->delete() : $this->store($courseId, 'DUE', false, self::HOURS);
            $this->audit->note($on ? 'course.reminders_on' : 'course.reminders_off', 'course', $courseId, ['course' => $this->courses->titles([$courseId])[$courseId] ?? '']);
        });
    }

    /**
     * Todo de una vez, para lo que corre solo.
     *
     * @return callable(string|null, Kind): list<int> por curso y clase, cuántas horas antes; nada si está apagado
     */
    public function reader(): callable
    {
        $rules = $this->load();

        return function (?string $courseId, string $kind) use ($rules): array {
            $general = $rules[''][$kind] ?? ['on' => true, 'hours' => self::HOURS];

            return $general['on'] && ($rules[$courseId ?? ''][$kind]['on'] ?? true) ? $general['hours'] : [];
        };
    }

    /** @return array<string, array<string, array{on: bool, hours: list<int>}>> por curso (vacío: toda la institución) y clase */
    private function load(): array
    {
        $rules = [];
        foreach ($this->context->elevate(fn (): array => DB::table('reminder_rules')->selectRaw('course_id, kind, is_enabled, to_json(hours_before) as hours')->get()->all()) as $row) {
            /** @var list<int> $hours */
            $hours = json_decode((string) $row->hours, true, flags: JSON_THROW_ON_ERROR);
            $rules[(string) $row->course_id][(string) $row->kind] = ['on' => (bool) $row->is_enabled, 'hours' => $hours];
        }

        return $rules;
    }

    /** @param list<int> $hours */
    private function store(?string $courseId, string $kind, bool $on, array $hours): void
    {
        DB::table('reminder_rules')->upsert([['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'kind' => $kind, 'is_enabled' => $on, 'hours_before' => '{'.implode(',', $hours).'}']],
            ['tenant_id', 'course_id', 'kind'], ['is_enabled', 'hours_before']);
    }
}
