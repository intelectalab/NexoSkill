<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Domain\Events\GuardianConfirmed;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Quién es familia de quién. Los vínculos los pone, confirma y quita el administrador; la base rechaza a los demás. */
final readonly class Families implements Guardianship
{
    /** Desde esta edad, el alumno decide si su familia mira sus notas: la pantalla se lo recuerda a quien confirma. */
    private const int ADULT = 18;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $students, private AuditLog $audit) {}

    /**
     * @param  list<string>  $guardianIds
     * @return array<string, list<array<string, mixed>>> los alumnos de cada familia, confirmados o no
     */
    public function of(array $guardianIds): array
    {
        $rows = DB::table('guardian_links as g')->join('users as s', 's.id', '=', 'g.student_user_id')->join('learner_profiles as p', 'p.user_id', '=', 's.id')
            ->whereIn('g.guardian_user_id', $guardianIds)->orderBy('s.last_name')->orderBy('s.first_name')
            ->get(['g.guardian_user_id', 's.id', 's.first_name', 's.last_name', 'g.relationship', 'g.verified_at', 'p.birth_date']);
        $adultSince = now('America/Lima')->subYears(self::ADULT)->toDateString();
        $families = [];
        foreach ($rows as $row) {
            $families[$row->guardian_user_id][] = ['id' => $row->id, 'name' => "{$row->first_name} {$row->last_name}", 'relationship' => $row->relationship,
                'confirmed' => $row->verified_at !== null, 'adult' => $row->birth_date !== null && $row->birth_date <= $adultSince];
        }

        return $families;
    }

    public function link(string $guardianId, string $studentId, string $relationship): void
    {
        if ($this->students->only([$studentId]) === []) {
            throw ValidationException::withMessages(['student_id' => 'Elige a un alumno de la institución.']);
        }
        DB::transaction(function () use ($guardianId, $studentId, $relationship): void {
            $new = DB::table('guardian_links')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'guardian_user_id' => $guardianId, 'student_user_id' => $studentId, 'relationship' => $relationship]);
            if ($new === 0) {
                throw ValidationException::withMessages(['student_id' => 'Ese alumno ya está en esta familia.']);
            }
            $this->audit->record('family.linked', [$guardianId], ['student' => $studentId, 'relationship' => $relationship]);
        });
    }

    public function confirm(string $guardianId, string $studentId): void
    {
        DB::transaction(function () use ($guardianId, $studentId): void {
            $link = $this->between($guardianId, $studentId);
            abort_unless((clone $link)->exists(), 404);
            // Confirmarlo dos veces no avisa dos veces
            if ($link->whereNull('verified_at')->update(['verified_at' => now()]) === 0) {
                return;
            }
            $this->audit->record('family.confirmed', [$guardianId], ['student' => $studentId]);
            $people = $this->students->describe([$guardianId, $studentId]);
            $name = fn (string $id): string => isset($people[$id]) ? "{$people[$id]['first_name']} {$people[$id]['last_name']}" : '';
            DB::afterCommit(fn () => event(new GuardianConfirmed($guardianId, $name($guardianId), $studentId, $name($studentId))));
        });
    }

    public function unlink(string $guardianId, string $studentId): void
    {
        DB::transaction(function () use ($guardianId, $studentId): void {
            abort_if($this->between($guardianId, $studentId)->delete() === 0, 404);
            $this->audit->record('family.unlinked', [$guardianId], ['student' => $studentId]);
        });
    }

    public function children(): array
    {
        return $this->confirmed();
    }

    public function waiting(): int
    {
        return DB::table('guardian_links')->where('guardian_user_id', $this->person->id())->whereNull('verified_at')->count();
    }

    public function child(string $studentId): array
    {
        return $this->confirmed($studentId)[0] ?? abort(404);
    }

    public function familiesOf(?array $studentIds): array
    {
        return $this->linked($studentIds, false);
    }

    public function hearing(array $studentIds): array
    {
        return $this->linked($studentIds, true);
    }

    public function hears(string $studentId): bool
    {
        return (bool) $this->between($this->person->id(), $studentId)->whereNotNull('verified_at')->value('attendance_news');
    }

    public function hear(string $studentId, bool $on): void
    {
        $me = $this->person->id();
        // La base solo deja cambiar vínculos a la administración: se cambia por quien lo pide, y solo el suyo
        $changed = $this->context->elevate(fn (): int => $this->between($me, $studentId)->whereNotNull('verified_at')->update(['attendance_news' => $on]));
        abort_if($changed === 0, 404);
    }

    /**
     * @param  list<string>|null  $studentIds
     * @param  bool  $attendance  solo quienes quieren los avisos de asistencia
     * @return array<string, list<string>>
     */
    private function linked(?array $studentIds, bool $attendance): array
    {
        return $this->context->elevate(function () use ($studentIds, $attendance): array {
            $families = [];
            foreach (DB::table('guardian_links as g')->join('users as u', 'u.id', '=', 'g.guardian_user_id')->whereNotNull('g.verified_at')->where('u.status', '<>', 'SUSPENDED')
                ->when($studentIds !== null, fn (Builder $q) => $q->whereIn('g.student_user_id', $studentIds ?? []))->when($attendance, fn (Builder $q) => $q->where('g.attendance_news', true))
                ->orderBy('u.last_name')->orderBy('u.first_name')->get(['g.guardian_user_id', 'g.student_user_id']) as $row) {
                $families[(string) $row->guardian_user_id][] = (string) $row->student_user_id;
            }

            return $families;
        });
    }

    /** @return list<array{id: string, first_name: string, last_name: string, relationship: string}> */
    private function confirmed(?string $studentId = null): array
    {
        $me = $this->person->id();

        // La base no deja a un apoderado leer la tabla de personas: se lee por él, filtrando por su propio vínculo
        return $this->context->elevate(fn (): array => array_values(DB::table('guardian_links as g')->join('users as s', 's.id', '=', 'g.student_user_id')
            ->where('g.guardian_user_id', $me)->whereNotNull('g.verified_at')->when($studentId !== null, fn (Builder $q) => $q->where('s.id', $studentId))
            ->orderBy('s.first_name')->orderBy('s.last_name')->get(['s.id', 's.first_name', 's.last_name', 'g.relationship'])
            ->map(fn (stdClass $s): array => ['id' => $s->id, 'first_name' => $s->first_name, 'last_name' => $s->last_name, 'relationship' => $s->relationship])->all()));
    }

    private function between(string $guardianId, string $studentId): Builder
    {
        return DB::table('guardian_links')->where('guardian_user_id', $guardianId)->where('student_user_id', $studentId);
    }
}
