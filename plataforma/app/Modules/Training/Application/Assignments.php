<?php

declare(strict_types=1);

namespace App\Modules\Training\Application;

use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Training\Domain\Events\CourseAssigned;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Los cursos asignados y quién está al día en cada uno. Nada de eso se escribe a mano: sale del avance de cada persona.
 *
 * @phpstan-type Standing array{user_id: string, percent: int, state: 'OK'|'PENDING'|'LATE', due_on: string, done_on: string|null, valid_until: string|null}
 */
final readonly class Assignments
{
    /** Con cuántos días se puede llevar otra vez un curso antes de que venza. */
    public const int RENEW_BEFORE = 30;

    public function __construct(private TenantContext $context, private CourseCompletion $completion, private CourseSeats $seats, private CourseDirectory $courses, private StudentDirectory $people) {}

    /** @return list<stdClass> con el título de su curso; las de un curso que ya no está publicado no cuentan */
    public function all(): array
    {
        $rows = DB::table('org_assignments as a')->leftJoin('org_areas as r', 'r.id', '=', 'a.area_id')->orderBy('a.due_on')->orderBy('a.id')->get(['a.*', 'r.name as area']);
        $titles = $this->completion->titles(array_values(array_unique($rows->pluck('course_id')->all())));

        return array_values($rows->each(fn (stdClass $a) => $a->title = $titles[$a->course_id] ?? '')->all());
    }

    /**
     * Cómo va cada persona en cada asignación.
     *
     * @param  list<stdClass>  $assignments
     * @return array<string, list<Standing>> por asignación
     */
    public function standings(array $assignments, ?string $personId = null): array
    {
        if ($assignments === []) {
            return [];
        }
        $everyone = $personId === null ? $this->people->withRole('STUDENT') : [$personId];
        $areas = $this->areas();
        $progress = $this->completion->of(array_values(array_unique(array_column($assignments, 'course_id'))), $personId);
        $zone = $this->zone();
        $today = Carbon::now($zone)->toDateString();
        $result = [];
        foreach ($assignments as $a) {
            $days = (int) Carbon::parse($a->assigned_on)->diffInDays(Carbon::parse($a->due_on));
            $result[$a->id] = [];
            foreach ($everyone as $id) {
                if ($a->area_id !== null && ($areas[$id] ?? null) !== $a->area_id) {
                    continue;
                }
                $p = $progress[$a->course_id][$id] ?? null;
                $joined = $p === null ? $today : Carbon::parse($p['enrolled_at'])->setTimezone($zone)->toDateString();
                // Quien llegó después tiene los mismos días que tuvieron los demás
                $due = $joined > $a->assigned_on ? max($a->due_on, Carbon::parse($joined)->addDays($days)->toDateString()) : $a->due_on;
                $done = ($p['done_at'] ?? null) === null ? null : Carbon::parse($p['done_at'])->setTimezone($zone)->toDateString();
                $until = $done === null || $a->renew_months === null ? null : Carbon::parse($done)->addMonthsNoOverflow((int) $a->renew_months)->toDateString();
                $valid = $done !== null && ($until === null || $until >= $today);
                $due = $until ?? $due;
                $result[$a->id][] = ['user_id' => $id, 'percent' => $p['percent'] ?? 0, 'state' => $valid ? 'OK' : ($due < $today ? 'LATE' : 'PENDING'), 'due_on' => $due, 'done_on' => $done, 'valid_until' => $until];
            }
        }

        return $result;
    }

    /** Inscribe a quien le toca un curso y todavía no está en él, y se lo avisa. Repetirlo no cambia nada. */
    public function sync(?string $personId = null): void
    {
        $all = $this->all();
        $standings = $this->standings($all, $personId);
        $inside = [];
        foreach ($all as $a) {
            $ids = array_column($standings[$a->id], 'user_id');
            $inside[$a->course_id] ??= $this->courses->students($a->course_id);
            $new = array_values(array_diff($ids, $inside[$a->course_id]));
            if ($new !== []) {
                $this->seats->enroll($a->course_id, $new, 'training');
                $inside[$a->course_id] = [...$inside[$a->course_id], ...$new];
                $this->announce($a, $new);
            }
        }
    }

    /** @return string la nueva asignación */
    public function assign(string $courseId, ?string $areaId, bool $required, string $dueOn, ?int $renewMonths): string
    {
        return DB::transaction(function () use ($courseId, $areaId, $required, $dueOn, $renewMonths): string {
            $id = (string) Str::uuid7();
            DB::table('org_assignments')->insert([
                'id' => $id,
                'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'area_id' => $areaId, 'is_required' => $required,
                'assigned_on' => $this->today(), 'due_on' => $dueOn, 'renew_months' => $renewMonths,
            ]);
            $assignment = DB::table('org_assignments')->where('id', $id)->sole();
            $assignment->title = $this->completion->titles([$courseId])[$courseId] ?? '';
            $ids = array_column($this->standings([$assignment])[$id] ?? [], 'user_id');
            $this->seats->enroll($courseId, $ids, 'training');
            $this->announce($assignment, $ids);

            return $id;
        });
    }

    /**
     * Avisa a quienes todavía no están al día.
     *
     * @param  list<string>  $ids
     */
    private function announce(stdClass $a, array $ids): void
    {
        $due = [];
        foreach ($this->standings([$a])[$a->id] as $one) {
            if ($one['state'] !== 'OK' && in_array($one['user_id'], $ids, true)) {
                $due[$one['user_id']] = $one['due_on'];
            }
        }
        if ($due !== []) {
            DB::afterCommit(fn () => event(new CourseAssigned($a->id, $a->course_id, $a->title, (bool) $a->is_required, $due)));
        }
    }

    /** @return array<string, string> el área de cada persona */
    public function areas(): array
    {
        /** @var array<string, string> */
        return DB::table('org_area_members')->pluck('area_id', 'user_id')->all();
    }

    public function today(int $plusDays = 0): string
    {
        return Carbon::now($this->zone())->addDays($plusDays)->toDateString();
    }

    private function zone(): string
    {
        $zone = DB::table('tenant_settings')->value('timezone');

        return is_string($zone) ? $zone : 'America/Lima';
    }
}
