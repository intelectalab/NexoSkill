<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Lti\Application\Contracts\ExternalItems;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Qué herramienta lleva cada elemento y si cuenta para la nota. Vive en course_activities.settings_json hasta que se publica. */
final readonly class ItemTools implements ExternalItems
{
    private const float DEFAULT_WEIGHT = 10;

    public function __construct(private TenantContext $context) {}

    public function offered(): bool
    {
        return DB::table('lti_tools')->where('status', 'ACTIVE')->exists();
    }

    public function load(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $rows = DB::table('course_activities')->whereIn('id', $ids)->get(['id', 'weight', 'settings_json']);
        $settings = $rows->mapWithKeys(fn (stdClass $r): array => [$r->id => (array) json_decode($r->settings_json, true, flags: JSON_THROW_ON_ERROR)]);
        $tools = DB::table('lti_tools')->whereIn('id', $settings->pluck('tool_id')->filter()->unique()->all())->get(['id', 'name', 'status', 'sends_names'])->keyBy('id');

        return $rows->mapWithKeys(function (stdClass $r) use ($settings, $tools): array {
            $s = $settings[$r->id] ?? [];
            $tool = $tools[$s['tool_id'] ?? ''] ?? null;

            return [$r->id => ['tool_id' => $s['tool_id'] ?? null, 'tool' => $tool === null ? null : ['name' => $tool->name, 'open' => $tool->status === 'ACTIVE', 'names' => $tool->sends_names],
                'url' => $s['url'] ?? '', 'text' => $s['text'] ?? '', 'policy' => $s['policy'] ?? 'NONE', 'weight' => (float) $r->weight]];
        })->all();
    }

    public function save(string $itemId, array $data): void
    {
        $validator = validator($data, [
            'tool_id' => ['required', 'uuid'],
            'url' => ['nullable', 'string', 'max:1000'],
            'text' => ['nullable', 'string', 'max:5000'],
            'policy' => ['required', 'in:LAST,NONE'],
            'weight' => ['nullable', 'decimal:0,2', 'between:0,1000'],
        ], [
            'tool_id.*' => 'Elige la herramienta.',
            'url.*' => 'El enlace es demasiado largo.',
            'text.*' => 'Es demasiado largo: hasta 5000 letras.',
            'policy.*' => 'Elige si cuenta para la nota.',
            'weight.*' => 'Un número de 0 a 1000.',
        ]);
        if ($validator->fails()) {
            throw ValidationException::withMessages(collect($validator->errors()->messages())->mapWithKeys(fn (array $m, string $field): array => ["external.$field" => $m])->all());
        }
        $clean = $validator->validated();
        $before = (array) json_decode((string) DB::table('course_activities')->where('id', $itemId)->value('settings_json'), true);
        // La que ya tenía se conserva aunque la hayan desactivado
        $tool = DB::table('lti_tools')->where('id', $clean['tool_id'])->where(fn ($q) => $q->where('status', 'ACTIVE')->orWhere('id', $before['tool_id'] ?? null))->first(['id', 'launch_url', 'keys_url'])
            ?? throw ValidationException::withMessages(['external.tool_id' => 'Elige la herramienta.']);
        if ($tool->id !== ($before['tool_id'] ?? $tool->id) && $this->hasWork([$itemId])) {
            throw ValidationException::withMessages(['external.tool_id' => 'Ya entraron alumnos: para usar otra herramienta, agrega un contenido nuevo.']);
        }
        $url = trim($clean['url'] ?? '');
        if ($url !== '' && (Tools::problemOf($url) !== null || Tools::originOf($url) !== Tools::originOf($tool->launch_url))) {
            throw ValidationException::withMessages(['external.url' => 'Debe ser un enlace de esa misma herramienta: '.Tools::originOf($tool->launch_url).'/…']);
        }
        if ($clean['policy'] === 'LAST' && $tool->keys_url === null) {
            throw ValidationException::withMessages(['external.policy' => 'Esta herramienta no puede mandar notas: a su registro le falta la dirección de sus claves.']);
        }
        $weight = $clean['weight'] ?? null;
        DB::table('course_activities')->where('id', $itemId)->update([
            'settings_json' => json_encode(['tool_id' => $tool->id, 'url' => $url, 'text' => trim($clean['text'] ?? ''), 'policy' => $clean['policy']], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            // Sin nota no pesa; al volver a contarla recupera el peso de siempre
            'weight' => $clean['policy'] === 'NONE' ? 0 : ($weight === null || (float) $weight === 0.0 && ($before['policy'] ?? 'NONE') === 'NONE' ? self::DEFAULT_WEIGHT : $weight),
        ]);
    }

    public function hasWork(array $ids): bool
    {
        return $ids !== [] && DB::table('lti_tool_results')->whereIn('activity_id', $ids)->exists();
    }

    public function snapshot(array $settings): array
    {
        return ['tool_id' => $settings['tool_id'] ?? null, 'url' => $settings['url'] ?? '', 'text' => $settings['text'] ?? '', 'policy' => $settings['policy'] ?? 'NONE'];
    }

    public function problem(array $settings): ?string
    {
        return ($settings['tool']['open'] ?? false) ? null : 'la institución desactivó su herramienta. Elige otra u ocúltalo.';
    }

    public function grades(array $items, array $studentIds): array
    {
        $grades = [];
        if ($items !== []) {
            foreach ($this->context->elevate(fn () => DB::table('lti_tool_results')->whereIn('activity_id', $items)->whereIn('student_id', $studentIds)->get(['activity_id', 'student_id', 'state', 'percent'])) as $r) {
                /** @var stdClass $r */
                $grades[$r->activity_id][$r->student_id] = ['percent' => $r->percent === null ? null : (float) $r->percent, 'state' => $r->state];
            }
        }

        return $grades;
    }
}
