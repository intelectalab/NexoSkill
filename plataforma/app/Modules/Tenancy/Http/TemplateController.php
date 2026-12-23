<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Tenancy\Application\Template;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** El administrador ajusta la plantilla de su tipo: las palabras, las opciones y el inicio del alumno. */
final readonly class TemplateController
{
    public function __construct(private TenantContext $context) {}

    public function update(Request $request): JsonResponse
    {
        $words = $request->input('words');
        if (is_array($words)) {
            $request->merge(['words' => array_map(fn (mixed $word) => is_string($word) ? mb_strtolower($word) : $word, $words)]);
        }
        $rules = ['off' => ['present', 'array', 'list'], 'off.*' => ['distinct', Rule::in(Template::FEATURES)],
            'home' => ['required', 'array', 'list'], 'home.*' => ['distinct', Rule::in(Template::BLOCKS)], 'words' => ['required', 'array']];
        foreach (Template::WORDS as $word) {
            $rules["words.$word"] = ['required', 'string', 'max:20', 'regex:/^\p{L}+( \p{L}+)*$/uD'];
        }
        /** @var array{words: array<string, string>, off: list<string>, home: list<string>} $clean */
        $clean = $request->validate($rules, [
            'words.*.required' => 'Escribe una palabra.', 'words.*.max' => 'Admite hasta 20 letras.', 'words.*.regex' => 'Usa solo letras.',
            'home.required' => 'Deja al menos una parte del inicio.',
        ]);

        return $this->save($request, ['words' => $clean['words'], 'off' => $clean['off'], 'home' => $clean['home']], 'institution.template_changed');
    }

    /** Vuelve a la de su tipo. */
    public function reset(Request $request): JsonResponse
    {
        return $this->save($request, null, 'institution.template_reset');
    }

    /** @param array<string, mixed>|null $template */
    private function save(Request $request, ?array $template, string $action): JsonResponse
    {
        $json = $template === null ? null : json_encode($template, JSON_THROW_ON_ERROR);
        $level = DB::transaction(function () use ($request, $json, $template, $action): string {
            $level = DB::table('tenant_settings')->lockForUpdate()->value('level');
            assert(is_string($level));
            DB::table('tenant_settings')->update(['template_json' => $json, 'updated_at' => now()]);
            DB::table('audit_events')->insert([
                'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
                'subject_type' => 'institution', 'subject_id' => $this->context->tenantId(), 'ip_address' => $request->ip(),
                'changes_json' => json_encode((object) ($template ?? []), JSON_THROW_ON_ERROR),
            ]);

            return $level;
        });

        return new JsonResponse(['data' => Template::of($level, $json)]);
    }
}
