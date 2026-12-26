<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Domain;

/**
 * Lo que guarda un paquete mientras se usa. Llega del navegador del alumno: se filtra otra vez aquí.
 *
 * @phpstan-type Outcome array{status: string, percent: float|null}
 */
final class Tracking
{
    private const int MAX_BYTES = 262_144;

    /** Lo que pone el sistema: el paquete lo lee, pero no lo cambia. */
    private const string READ_ONLY = '/^cmi\.(core\.(student_id|student_name|credit|lesson_mode|entry|total_time)|student_data\..*|learner_id|learner_name|credit|mode|entry|total_time|launch_data|comments_from_lms.*|completion_threshold|scaled_passing_score|max_time_allowed|time_limit_action|(.*\.)?_(children|count|version))$/';

    /**
     * @param  array<string, string>  $before
     * @param  array<array-key, mixed>  $new
     * @return array<string, string>|null null: pasa del límite
     */
    public static function merge(array $before, array $new): ?array
    {
        foreach ($new as $key => $value) {
            $key = (string) $key;
            if (preg_match('/^cmi\.[a-z0-9_.]{1,120}$/D', $key) === 1 && preg_match(self::READ_ONLY, $key) !== 1 && is_string($value)) {
                $before[$key] = str_replace("\0", '', mb_scrub($value));
            }
        }

        return strlen((string) json_encode($before)) > self::MAX_BYTES ? null : $before;
    }

    /**
     * En qué quedó. Aprobar vale más que completar.
     *
     * @param  array<string, string>  $cmi
     * @param  bool  $ended  el paquete avisó que terminó la sesión
     * @return Outcome
     */
    public static function outcome(array $cmi, string $version, ?float $mastery, bool $ended = false): array
    {
        $percent = self::percent($cmi, $version);
        if ($version === '1.2') {
            $said = strtolower($cmi['cmi.core.lesson_status'] ?? '');
            $status = match ($said) {
                'passed', 'p' => 'PASSED',
                'failed', 'f' => 'FAILED',
                'completed', 'c' => 'COMPLETED',
                'incomplete', 'i', 'browsed', 'b' => 'INCOMPLETE',
                // La norma dice que quien no informa nada y se cierra bien, terminó
                default => $ended ? 'COMPLETED' : 'STARTED',
            };
        } else {
            $status = match (strtolower($cmi['cmi.success_status'] ?? '')) {
                'passed' => 'PASSED',
                'failed' => 'FAILED',
                default => match (strtolower($cmi['cmi.completion_status'] ?? '')) {
                    'completed' => 'COMPLETED',
                    'incomplete' => 'INCOMPLETE',
                    default => 'STARTED',
                },
            };
        }
        // Si el paquete pide un mínimo, decide el puntaje
        if ($mastery !== null && $percent !== null && in_array($status, ['COMPLETED', 'PASSED', 'FAILED'], true)) {
            $status = $percent >= $mastery ? 'PASSED' : 'FAILED';
        }

        return ['status' => $status, 'percent' => $percent];
    }

    public static function isOver(string $status): bool
    {
        return in_array($status, ['COMPLETED', 'PASSED', 'FAILED'], true);
    }

    /** La nota de un intento terminado. Si el paquete no puso puntaje, haberlo completado vale todo. */
    public static function grade(string $status, ?float $percent): ?float
    {
        return self::isOver($status) ? $percent ?? ($status === 'FAILED' ? 0.0 : 100.0) : null;
    }

    /** @param array<string, string> $cmi */
    public static function seconds(array $cmi, string $version): int
    {
        $said = $cmi[$version === '1.2' ? 'cmi.core.session_time' : 'cmi.session_time'] ?? '';
        if (preg_match('/^(\d{1,4}):(\d{2}):(\d{2})(\.\d+)?$/D', $said, $p) === 1) {
            return (int) $p[1] * 3600 + (int) $p[2] * 60 + (int) $p[3];
        }
        if (preg_match('/^P(?:(\d{1,3})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,5})M)?(?:(\d{1,7})(?:\.\d+)?S)?)?$/D', $said, $p) === 1) {
            return (int) ($p[1] ?? 0) * 86400 + (int) ($p[2] ?? 0) * 3600 + (int) ($p[3] ?? 0) * 60 + (int) ($p[4] ?? 0);
        }

        return 0;
    }

    public static function time(int $seconds, string $version): string
    {
        [$h, $m, $s] = [intdiv($seconds, 3600), intdiv($seconds % 3600, 60), $seconds % 60];

        return $version === '1.2' ? sprintf('%04d:%02d:%02d', $h, $m, $s) : "PT{$h}H{$m}M{$s}S";
    }

    /** @param array<string, string> $cmi */
    private static function percent(array $cmi, string $version): ?float
    {
        if ($version === '2004' && is_numeric($cmi['cmi.score.scaled'] ?? null)) {
            return self::within((float) $cmi['cmi.score.scaled'] * 100);
        }
        $base = $version === '1.2' ? 'cmi.core.score' : 'cmi.score';
        $raw = $cmi["$base.raw"] ?? null;
        if (! is_numeric($raw)) {
            return null;
        }
        $min = is_numeric($cmi["$base.min"] ?? null) ? (float) $cmi["$base.min"] : 0.0;
        $max = is_numeric($cmi["$base.max"] ?? null) ? (float) $cmi["$base.max"] : 100.0;

        return self::within($max > $min ? ((float) $raw - $min) / ($max - $min) * 100 : (float) $raw);
    }

    private static function within(float $percent): float
    {
        return round(max(0, min(100, $percent)), 2);
    }
}
