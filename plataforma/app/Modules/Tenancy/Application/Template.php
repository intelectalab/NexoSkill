<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application;

use App\Shared\Tenancy\Level;

/**
 * Lo que trae cada tipo de institución, con lo que ella haya cambiado encima.
 * Apagar una opción solo deja de mostrarla: no borra nada ni quita permisos.
 */
final class Template
{
    /** Lo que se puede apagar. */
    public const FEATURES = ['path', 'practice', 'rewards', 'mocks', 'grades', 'certificates', 'families', 'timetable', 'campuses', 'sales'];

    /** Lo que puede ver el alumno en su inicio. */
    public const BLOCKS = ['next', 'practice', 'today', 'soon', 'news'];

    /** Cada palabra, en singular y en plural. */
    public const WORDS = ['student', 'students', 'teacher', 'teachers', 'course', 'courses'];

    /** @return array{words: array<string, string>, off: list<string>, home: list<string>, custom: bool} */
    public static function of(string $level, ?string $saved): array
    {
        /** @var array{words?: array<string, string>, off?: list<string>, home?: list<string>} $own */
        $own = $saved === null ? [] : json_decode($saved, true, 512, JSON_THROW_ON_ERROR);
        $base = self::base(Level::from($level));
        // Vender empieza apagado en todos los tipos, y en kinder no se enciende: un niño no ve precios
        $off = $own['off'] ?? [...$base['off'], 'sales'];
        if ($level === Level::Kinder->value && ! in_array('sales', $off, true)) {
            $off[] = 'sales';
        }

        return [
            'words' => [...$base['words'], ...$own['words'] ?? []],
            'off' => $off,
            'home' => $own['home'] ?? $base['home'],
            'custom' => $own !== [],
        ];
    }

    /** @return array{words: array<string, string>, off: list<string>, home: list<string>} */
    private static function base(Level $level): array
    {
        [$people, $off, $home] = match ($level) {
            Level::Kinder => [['niño', 'niños', 'docente', 'docentes'], ['path', 'practice', 'rewards', 'mocks', 'certificates'], self::BLOCKS],
            Level::Primary => [['alumno', 'alumnos', 'docente', 'docentes'], ['mocks'], self::BLOCKS],
            Level::School => [['alumno', 'alumnos', 'docente', 'docentes'], [], self::BLOCKS],
            Level::Higher => [['estudiante', 'estudiantes', 'docente', 'docentes'], ['families'], ['next', 'soon', 'practice', 'today', 'news']],
            Level::Company => [['colaborador', 'colaboradores', 'instructor', 'instructores'], ['path', 'rewards', 'grades', 'families', 'timetable'], ['next', 'soon', 'news', 'practice']],
        };

        return ['words' => array_combine(self::WORDS, [...$people, 'curso', 'cursos']), 'off' => $off, 'home' => $home];
    }
}
