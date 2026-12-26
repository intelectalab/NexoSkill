<?php

declare(strict_types=1);

namespace App\Modules\Training\Http;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Training\Application\Assignments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las áreas de la institución, su gente y cuánta está al día con lo obligatorio. */
final readonly class AreaController
{
    public function __construct(private Assignments $assignments, private StudentDirectory $people, private TenantContext $context, private AuditTrail $audit) {}

    public function index(): JsonResponse
    {
        $required = array_values(array_filter($this->assignments->all(), fn (stdClass $a): bool => (bool) $a->is_required));
        $standings = $this->assignments->standings($required);
        $areaOf = $this->assignments->areas();
        $everyone = $this->people->withRole('STUDENT');
        $areas = DB::table('org_areas')->orderByRaw('lower(name)')->get(['id', 'name', 'responsible_user_id']);
        $names = $this->people->describe(array_values(array_unique(array_filter($areas->pluck('responsible_user_id')->all()))));
        $sizes = array_count_values(array_intersect_key($areaOf, array_flip($everyone)));

        /** @var array<string, array<string, array{ok: int, total: int}>> $counts por área («» es sin área) y asignación */
        $counts = [];
        $missing = [];
        $ok = $total = 0;
        foreach ($required as $a) {
            foreach ($standings[$a->id] as $one) {
                $area = $areaOf[$one['user_id']] ?? '';
                $counts[$area][$a->id] ??= ['ok' => 0, 'total' => 0];
                $counts[$area][$a->id]['total']++;
                $total++;
                if ($one['state'] === 'OK') {
                    $counts[$area][$a->id]['ok']++;
                    $ok++;
                } else {
                    $missing[$one['user_id']] = true;
                }
            }
        }
        $courses = fn (string $area): array => array_values(array_map(fn (stdClass $a): array => ['id' => $a->id, 'course' => $a->title, ...$counts[$area][$a->id]], array_filter($required, fn (stdClass $a): bool => isset($counts[$area][$a->id]))));

        return new JsonResponse([
            'data' => $areas->map(fn (stdClass $r): array => [
                'id' => $r->id, 'name' => $r->name, 'people' => $sizes[$r->id] ?? 0, 'courses' => $courses($r->id),
                'responsible' => isset($names[$r->responsible_user_id ?? '']) ? ['id' => $r->responsible_user_id, 'name' => "{$names[$r->responsible_user_id]['first_name']} {$names[$r->responsible_user_id]['last_name']}"] : null,
            ])->all(),
            'rest' => ['people' => count(array_diff($everyone, array_keys($areaOf))), 'courses' => $courses('')],
            'percent' => $total === 0 ? null : (int) floor(100 * $ok / $total),
            'missing' => count($missing),
        ]);
    }

    public function save(Request $request, ?string $area = null): JsonResponse
    {
        $request->validate(['name' => ['required', 'string', 'max:60'], 'responsible_id' => ['present', 'nullable', 'uuid']], ['name.*' => 'Escribe el nombre del área, de hasta 60 letras.', 'responsible_id.*' => 'Elige a una persona de la institución.']);
        $responsible = $request->input('responsible_id');
        if (is_string($responsible) && $this->people->only([$responsible]) === [] && $this->people->only([$responsible], 'TEACHER') === [] && $this->people->only([$responsible], 'COORDINATOR') === []) {
            throw ValidationException::withMessages(['responsible_id' => 'Elige a una persona de la institución.']);
        }
        $row = ['name' => $request->string('name')->squish()->value(), 'responsible_user_id' => $responsible];
        try {
            DB::transaction(function () use ($area, $row): void {
                if ($area === null) {
                    $id = (string) Str::uuid7();
                    DB::table('org_areas')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId()]);
                } else {
                    abort_if(DB::table('org_areas')->where('id', $area)->update($row) === 0, 404);
                    $id = $area;
                }
                $this->audit->note('training.area_saved', 'area', $id, ['name' => $row['name']]);
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => 'Ya hay un área con ese nombre.']);
        }

        return $this->index();
    }

    /** Su gente queda sin área, y lo asignado solo a ella deja de pedirse. */
    public function destroy(string $area): JsonResponse
    {
        DB::transaction(function () use ($area): void {
            $name = DB::table('org_areas')->where('id', $area)->value('name');
            if (DB::table('org_areas')->where('id', $area)->delete() === 1) {
                $this->audit->note('training.area_deleted', 'area', $area, ['name' => $name]);
            }
        });

        return $this->index();
    }

    public function members(string $area): JsonResponse
    {
        abort_unless(DB::table('org_areas')->where('id', $area)->exists(), 404);
        /** @var list<string> $ids */
        $ids = DB::table('org_area_members')->where('area_id', $area)->pluck('user_id')->all();
        $people = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $people[] = ['id' => $id, ...$p];
        }
        usort($people, fn (array $a, array $b): int => strcoll(mb_strtolower("{$a['last_name']} {$a['first_name']}"), mb_strtolower("{$b['last_name']} {$b['first_name']}")));

        return new JsonResponse(['data' => $people]);
    }

    /** Una persona, o una lista de correos o códigos copiada de Excel. Quien estaba en otra área pasa a esta. */
    public function addMembers(Request $request, string $area): JsonResponse
    {
        $request->validate(['person_id' => ['required_without:list', 'nullable', 'uuid'], 'list' => ['nullable', 'string', 'max:200000']]);
        $name = DB::table('org_areas')->where('id', $area)->value('name') ?? abort(404);
        $lines = array_values(array_unique(array_filter(array_map(fn (string $l): string => trim((string) preg_replace('/[\t;,].*$/u', '', $l)), preg_split('/\R/u', $request->string('list')->value()) ?: []), fn (string $l): bool => $l !== '')));
        $found = $lines === [] ? [] : $this->people->findStudents(array_slice($lines, 0, 2000));
        $ids = $this->people->only(array_values(array_unique(array_filter([...array_values($found), $request->input('person_id')]))));
        if ($ids !== []) {
            DB::transaction(function () use ($ids, $area, $name): void {
                DB::table('org_area_members')->upsert(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'user_id' => $id, 'area_id' => $area], $ids), ['tenant_id', 'user_id'], ['area_id']);
                $this->assignments->sync();
                $this->audit->note('training.members_added', 'area', $area, ['name' => $name, 'people' => count($ids)]);
            });
        }

        return new JsonResponse([...(array) $this->members($area)->getData(true), 'added' => count($ids), 'unknown' => array_keys(array_filter($found, fn (?string $id): bool => $id === null))]);
    }

    public function removeMember(string $area, string $person): JsonResponse
    {
        DB::transaction(function () use ($area, $person): void {
            if (DB::table('org_area_members')->where('area_id', $area)->where('user_id', $person)->delete() === 1) {
                $this->audit->note('training.member_removed', 'person', $person);
            }
        });

        return $this->members($area);
    }

    /** Una fila por persona y curso, para el archivo que se muestra en una inspección. */
    public function report(): JsonResponse
    {
        $all = $this->assignments->all();
        $areas = DB::table('org_areas')->pluck('name', 'id')->all();
        $areaOf = $this->assignments->areas();
        $people = $this->people->describe($this->people->withRole('STUDENT'));
        $rows = [];
        $standings = $this->assignments->standings($all);
        foreach ($all as $a) {
            foreach ($standings[$a->id] as $s) {
                $p = $people[$s['user_id']] ?? null;
                $p === null || $rows[] = ['area' => $areas[$areaOf[$s['user_id']] ?? ''] ?? null, 'last_name' => $p['last_name'], 'first_name' => $p['first_name'], 'code' => $p['code'], 'email' => $p['email'],
                    'course' => $a->title, 'required' => (bool) $a->is_required, 'percent' => $s['percent'], 'state' => $s['state'], 'done_on' => $s['done_on'], 'due_on' => $s['due_on'], 'valid_until' => $s['valid_until']];
            }
        }
        usort($rows, fn (array $a, array $b): int => [$a['area'] === null, $a['area'], $a['last_name'], $a['first_name'], $a['course']] <=> [$b['area'] === null, $b['area'], $b['last_name'], $b['first_name'], $b['course']]);

        return new JsonResponse(['data' => $rows]);
    }
}
