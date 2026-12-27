<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\StudentGrades;
use App\Modules\Courses\Domain\ItemType;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/**
 * Qué módulos aprobó una persona: terminó lo obligatorio y su promedio llega al mínimo del módulo. Sin nada
 * calificado, basta terminarlo. Lo aprobado se guarda y no se pierde.
 */
final readonly class SectionPasses
{
    public function __construct(private TenantContext $context, private StudentGrades $grades) {}

    /** @param array<string, mixed> $snapshot */
    public static function matter(array $snapshot): bool
    {
        return array_filter($snapshot['sections'], fn (array $s): bool => ($s['opens_with'] ?? null) !== null) !== [];
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     * @return array<string, bool> por módulo
     */
    public function of(string $studentId, string $courseId, array $snapshot, array $done, bool $onTrial): array
    {
        $ids = array_column($snapshot['sections'], 'id');
        $kept = DB::table('section_passes')->where('user_id', $studentId)->whereIn('section_id', $ids)->pluck('section_id')->flip()->all();
        $percents = null;
        $passed = $new = [];
        foreach ($snapshot['sections'] as $section) {
            $passed[$section['id']] = isset($kept[$section['id']]);
            // A quien solo lo prueba se le mide con lo que puede abrir
            $items = array_filter($section['items'], fn (array $i): bool => ! $i['hidden'] && ! ($onTrial && ($i['for_sale'] ?? false)));
            $required = array_column(array_filter($items, fn (array $i): bool => $i['required']), 'id');
            if ($passed[$section['id']] || $items === [] || ($onTrial && $required === []) || array_diff($required, array_keys($done)) !== []) {
                continue;
            }
            $graded = array_filter($items, self::isGraded(...));
            if ($graded !== []) {
                $percents ??= array_column($this->grades->course($studentId, $courseId)['items'], 'percent', 'id');
                $mine = array_filter(array_map(fn (array $i): ?float => isset($percents[$i['id']]) ? (float) $percents[$i['id']] : null, $graded), fn (?float $p): bool => $p !== null);
                $waiting = array_filter($graded, fn (array $i): bool => $i['required'] && ! isset($percents[$i['id']]));
                // Lo que espera al docente todavía puede cambiar el promedio
                if ($waiting !== [] || ($mine !== [] && array_sum($mine) / count($mine) < ($section['pass_percent'] ?? 60))) {
                    continue;
                }
            }
            $passed[$section['id']] = true;
            $new[] = ['tenant_id' => $this->context->tenantId(), 'section_id' => $section['id'], 'user_id' => $studentId];
        }
        if ($new !== []) {
            // Un módulo ya quitado del borrador puede seguir en lo publicado
            $this->context->elevate(function () use ($new): void {
                $alive = DB::table('course_sections')->whereIn('id', array_column($new, 'section_id'))->pluck('id')->all();
                DB::table('section_passes')->insertOrIgnore(array_values(array_filter($new, fn (array $n): bool => in_array($n['section_id'], $alive, true))));
            });
        }

        return $passed;
    }

    /** @param array<string, mixed> $item */
    private static function isGraded(array $item): bool
    {
        // Los demás llevan nota solo si el docente lo pide
        return ItemType::from($item['type'])->isGraded() || in_array($item['type'], [ItemType::Scorm->value, ItemType::External->value, ItemType::Forum->value], true) && ($item['content']['policy'] ?? 'NONE') !== 'NONE';
    }

    /**
     * El mínimo con el que se aprueba, si el módulo lleva algo con nota.
     *
     * @param  array<string, mixed>  $section
     */
    public static function minimum(array $section): ?int
    {
        return array_filter($section['items'], fn (array $i): bool => ! $i['hidden'] && self::isGraded($i)) === [] ? null : (int) ($section['pass_percent'] ?? 60);
    }
}
