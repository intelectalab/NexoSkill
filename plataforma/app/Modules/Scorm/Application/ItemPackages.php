<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Scorm\Application\Contracts\ScormItems;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Qué paquete lleva cada elemento y cómo se cuenta. Vive en course_activities.settings_json hasta que se publica. */
final readonly class ItemPackages implements ScormItems
{
    private const float DEFAULT_WEIGHT = 10;

    public function __construct(private CourseDirectory $courses, private Packages $packages) {}

    public function offered(): bool
    {
        return Packages::offered();
    }

    public function load(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $rows = DB::table('course_activities')->whereIn('id', $ids)->get(['id', 'weight', 'settings_json']);
        $settings = $rows->mapWithKeys(fn (stdClass $r): array => [$r->id => (array) json_decode($r->settings_json, true, flags: JSON_THROW_ON_ERROR)]);
        $packages = $this->packages->show(array_values($settings->pluck('package_id')->filter()->unique()->all()));

        return $rows->mapWithKeys(fn (stdClass $r): array => [$r->id => [
            'text' => $settings[$r->id]['text'] ?? '', 'attempts' => $settings[$r->id]['attempts'] ?? null, 'policy' => $settings[$r->id]['policy'] ?? 'NONE',
            'weight' => (float) $r->weight, 'package_id' => $settings[$r->id]['package_id'] ?? null, 'package' => $packages[$settings[$r->id]['package_id'] ?? ''] ?? null,
        ]])->all();
    }

    public function save(string $courseId, string $itemId, array $data): void
    {
        $validator = validator($data, [
            'package_id' => ['required', 'uuid'],
            'text' => ['nullable', 'string', 'max:5000'],
            'attempts' => ['nullable', 'integer', 'between:1,10'],
            'policy' => ['required', 'in:BEST,LAST,NONE'],
            'weight' => ['nullable', 'decimal:0,2', 'between:0,1000'],
        ], [
            'package_id.*' => 'Sube el paquete.',
            'text.*' => 'Es demasiado largo: hasta 5000 letras.',
            'attempts.*' => 'De 1 a 10 intentos, o vacío para no poner límite.',
            'policy.*' => 'Elige qué nota cuenta.',
            'weight.*' => 'Un número de 0 a 1000.',
        ]);
        if ($validator->fails()) {
            throw ValidationException::withMessages(collect($validator->errors()->messages())->mapWithKeys(fn (array $m, string $field): array => ["scorm.$field" => $m])->all());
        }
        $clean = $validator->validated();
        $package = DB::table('scorm_packages')->where('id', $clean['package_id'])->first(['id', 'course_id', 'status'])
            ?? throw ValidationException::withMessages(['scorm.package_id' => 'Sube el paquete.']);
        if ($package->course_id !== $courseId) {
            // De otro curso, solo si también lo dicta
            $this->courses->authorize($package->course_id);
            if ($package->status !== 'READY') {
                throw ValidationException::withMessages(['scorm.package_id' => 'El paquete todavía se está revisando o no se admitió.']);
            }
            $package->id = $this->packages->copyTo($package->id, $courseId);
        } elseif ($package->status === 'REJECTED') {
            throw ValidationException::withMessages(['scorm.package_id' => 'Este paquete no se admitió. Sube otro.']);
        }
        $weight = $clean['weight'] ?? null;
        DB::table('course_activities')->where('id', $itemId)->update([
            'settings_json' => json_encode(['package_id' => $package->id, 'text' => trim($clean['text'] ?? ''), 'attempts' => $clean['attempts'] ?? null, 'policy' => $clean['policy']], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            // Sin nota no pesa; al volver a contarla recupera el peso de siempre
            'weight' => $clean['policy'] === 'NONE' ? 0 : ($weight === null || (float) $weight === 0.0 && $data['policy'] !== $this->before($itemId) ? self::DEFAULT_WEIGHT : $weight),
        ]);
    }

    public function hasWork(array $ids): bool
    {
        return $ids !== [] && DB::table('scorm_attempts')->whereIn('activity_id', $ids)->exists();
    }

    public function snapshot(array $settings): array
    {
        return ['package_id' => $settings['package_id'], 'text' => $settings['text'], 'attempts' => $settings['attempts'], 'policy' => $settings['policy']];
    }

    public function problem(array $settings): ?string
    {
        return match ($settings['package']['status'] ?? null) {
            'READY' => null,
            'CHECKING' => 'todavía se está revisando su paquete. Prueba en un minuto.',
            default => 'le falta el paquete, o no se admitió. Sube otro.',
        };
    }

    private function before(string $itemId): string
    {
        return (string) (DB::table('course_activities')->where('id', $itemId)->value('settings_json->policy') ?? 'NONE');
    }
}
