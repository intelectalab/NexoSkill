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
    public const FEATURES = ['path', 'practice', 'rewards', 'mocks', 'grades', 'certificates', 'families', 'timetable', 'campuses', 'sales', 'training'];

    /** Lo que puede ver el alumno en su inicio. */
    public const BLOCKS = ['next', 'practice', 'today', 'soon', 'news', 'shop', 'training'];

    /** Donde la institución matricula: sin cursos por comprar. */
    private const USUAL_HOME = ['next', 'practice', 'today', 'soon', 'news'];

    /** Cada palabra, en singular y en plural. */
    public const WORDS = ['student', 'students', 'teacher', 'teachers', 'course', 'courses'];

    /** @return array{words: array<string, string>, off: list<string>, home: list<string>, custom: bool} */
    public static function of(string $level, ?string $saved): array
    {
        /** @var array{words?: array<string, string>, off?: list<string>, home?: list<string>} $own */
        $own = $saved === null ? [] : json_decode($saved, true, 512, JSON_THROW_ON_ERROR);
        $base = self::base(Level::from($level));
        // En kinder no se vende ni se asigna aunque lo hayan encendido: un niño no ve precios ni plazos
        $off = $own['off'] ?? $base['off'];
        if ($level === Level::Kinder->value) {
            $off = array_values(array_unique([...$off, 'sales', 'training']));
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
            Level::Kinder => [['niño', 'niños', 'docente', 'docentes'], ['path', 'practice', 'rewards', 'mocks', 'certificates', 'sales', 'training'], self::USUAL_HOME],
            Level::Primary => [['alumno', 'alumnos', 'docente', 'docentes'], ['mocks', 'sales', 'training'], self::USUAL_HOME],
            Level::School => [['alumno', 'alumnos', 'docente', 'docentes'], ['sales', 'training'], self::USUAL_HOME],
            Level::Higher => [['estudiante', 'estudiantes', 'docente', 'docentes'], ['families', 'sales', 'training'], ['next', 'soon', 'practice', 'today', 'news']],
            // Estas dos viven de vender: empiezan con la venta encendida y le muestran al alumno qué más puede llevar
            Level::Academy => [['estudiante', 'estudiantes', 'docente', 'docentes'], ['grades', 'families', 'timetable', 'training'], ['next', 'practice', 'soon', 'news', 'shop']],
            Level::Center => [['participante', 'participantes', 'instructor', 'instructores'], ['grades', 'families', 'training'], ['next', 'today', 'soon', 'news', 'shop']],
            Level::Company => [['colaborador', 'colaboradores', 'instructor', 'instructores'], ['path', 'rewards', 'grades', 'families', 'timetable', 'sales'], ['training', 'soon', 'practice', 'news']],
        };

        return ['words' => array_combine(self::WORDS, [...$people, 'curso', 'cursos']), 'off' => $off, 'home' => $home];
    }
}
