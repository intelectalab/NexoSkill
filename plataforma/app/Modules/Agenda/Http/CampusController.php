<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Los locales de la institución. Los ve quien arma un horario; los cambia el administrador. */
final readonly class CampusController
{
    public function __construct(private AuditTrail $audit, private TenantContext $context, private StudentDirectory $people) {}

    public function index(): JsonResponse
    {
        return $this->all();
    }

    public function store(Request $request): JsonResponse
    {
        $new = $this->campus($request, null);
        DB::table('campuses')->insert([...$new, 'tenant_id' => $this->context->tenantId()]);
        $this->audit->note('campus.saved', 'campus', null, ['name' => $new['name']]);

        return $this->all(201);
    }

    public function update(Request $request, string $campus): JsonResponse
    {
        abort_unless(DB::table('campuses')->where('id', $campus)->exists(), 404);
        $new = $this->campus($request, $campus);
        DB::table('campuses')->where('id', $campus)->update($new);
        $this->audit->note('campus.saved', 'campus', $campus, ['name' => $new['name']]);

        return $this->all();
    }

    /** Los horarios que la usaban se quedan, sin sede. */
    public function destroy(string $campus): JsonResponse
    {
        $name = DB::table('campuses')->where('id', $campus)->value('name') ?? abort(404);
        DB::table('campuses')->where('id', $campus)->delete();
        $this->audit->note('campus.deleted', 'campus', $campus, ['name' => $name]);

        return $this->all();
    }

    private function all(int $status = 200): JsonResponse
    {
        $rows = DB::table('campuses as s')->orderByDesc('s.is_open')->orderBy('s.name')->get(['s.*', DB::raw('(select count(*) from class_blocks b where b.campus_id = s.id) as blocks')]);
        /** @var list<string> $managers */
        $managers = $rows->pluck('manager_id')->filter()->unique()->values()->all();
        $names = $this->people->describe($managers);

        return new JsonResponse(['data' => $rows->map(fn (object $s): array => [
            'id' => $s->id, 'name' => $s->name, 'address' => $s->address, 'capacity' => $s->capacity, 'open' => $s->is_open, 'blocks' => (int) $s->blocks,
            'manager' => isset($names[$s->manager_id]) ? ['id' => $s->manager_id, 'name' => "{$names[$s->manager_id]['first_name']} {$names[$s->manager_id]['last_name']}"] : null,
        ])->all()], $status);
    }

    /** @return array{name: string, address: string|null, manager_id: string|null, capacity: int|null, is_open: bool} */
    private function campus(Request $request, ?string $id): array
    {
        $request->validate([
            'name' => ['required', 'string', 'max:80'], 'address' => ['nullable', 'string', 'max:160'], 'manager_id' => ['nullable', 'uuid'], 'capacity' => ['nullable', 'integer', 'between:1,100000'], 'open' => ['required', 'boolean'],
        ], ['name.*' => 'Escribe el nombre, en hasta 80 letras.', 'address.*' => 'Hasta 160 letras.', 'manager_id.*' => 'Elige a una persona.', 'capacity.*' => 'Escribe cuántas personas entran.', 'open.*' => 'Elige si está abierta.']);
        $name = $request->string('name')->squish()->value();
        if (DB::table('campuses')->whereRaw('lower(name) = lower(?)', [$name])->when($id !== null, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['name' => 'Ya hay una sede con ese nombre.']);
        }
        $manager = $request->string('manager_id')->value() ?: null;
        if ($manager !== null && [...$this->people->only([$manager], 'TEACHER'), ...$this->people->only([$manager], 'COORDINATOR')] === []) {
            throw ValidationException::withMessages(['manager_id' => 'Elige a un docente o a un administrador.']);
        }

        return ['name' => $name, 'address' => $request->string('address')->squish()->value() ?: null, 'manager_id' => $manager, 'capacity' => $request->integer('capacity') ?: null, 'is_open' => $request->boolean('open')];
    }
}
