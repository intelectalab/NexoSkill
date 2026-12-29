<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\Scales;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Con qué escala se ponen las notas en la institución. */
final readonly class ScaleController
{
    public function __construct(private Scales $scales) {}

    public function index(): JsonResponse
    {
        $rule = DB::table('tenant_settings')->sole(['substitute_rule', 'teachers_set_substitute']);

        return new JsonResponse(['data' => ['scales' => $this->scales->all(), 'substitute_rule' => $rule->substitute_rule, 'teachers_set_substitute' => $rule->teachers_set_substitute]]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var array{name: string, kind: string, max?: int|null, decimals?: int|null, bands?: list<array{label: string, from: float|int}>|null, pass: string} $data */
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'], 'kind' => ['required', 'in:POINTS,LETTERS'],
            'max' => ['required_if:kind,POINTS', 'nullable', 'integer', 'between:1,1000'], 'decimals' => ['nullable', 'integer', 'between:0,2'],
            'bands' => ['required_if:kind,LETTERS', 'nullable', 'array', 'between:2,8'], 'bands.*.label' => ['required', 'string', 'max:8'], 'bands.*.from' => ['required', 'numeric', 'between:0,99'],
            'pass' => ['required', 'string', 'max:10'],
        ], ['name.*' => 'Escribe un nombre, de hasta 60 letras.', 'max.*' => 'La nota máxima va de 1 a 1000.', 'bands.*' => 'Usa entre 2 y 8 letras.', 'bands.*.label.*' => 'Cada letra lleva de 1 a 8 caracteres.', 'bands.*.from.*' => 'Un porcentaje de 0 a 99.', 'pass.*' => 'Escribe con qué nota se aprueba.']);
        $this->scales->create([...$data, 'name' => trim($data['name'])]);

        return $this->index()->setStatusCode(201);
    }

    public function makeDefault(string $scale): JsonResponse
    {
        $this->scales->makeDefault($scale);

        return $this->index();
    }

    public function archive(string $scale): JsonResponse
    {
        $this->scales->archive($scale);

        return $this->index();
    }

    /** Qué nota reemplaza un sustitutorio, y si cada docente puede elegir otra cosa en su curso. */
    public function substitute(Request $request, TenantContext $context): JsonResponse
    {
        $request->validate(['substitute_rule' => ['required', 'in:LOWEST,FIXED'], 'teachers_set_substitute' => ['required', 'boolean']]);
        $values = ['substitute_rule' => $request->string('substitute_rule')->value(), 'teachers_set_substitute' => $request->boolean('teachers_set_substitute')];
        DB::transaction(function () use ($values, $context): void {
            DB::table('tenant_settings')->update([...$values, 'updated_at' => now()]);
            DB::table('audit_events')->insert(['tenant_id' => $context->tenantId(), 'actor_user_id' => $context->userId(), 'action' => 'institution.substitute_rule_changed',
                'ip_address' => request()->ip(), 'subject_type' => 'institution', 'subject_id' => $context->tenantId(), 'changes_json' => json_encode($values, JSON_THROW_ON_ERROR)]);
        });

        return $this->index();
    }
}
