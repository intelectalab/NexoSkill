<?php

declare(strict_types=1);

namespace App\Modules\Billing\Domain;

/** Lo que un plan puede limitar o no traer, y cómo se le dice a quien puede resolverlo. */
final class PlanKeys
{
    /** Se cuentan. */
    public const array COUNTED = [
        // Los que entraron este mes. Pasarse no deja a nadie fuera: se avisa, y pasado un margen no se crean más cuentas
        'STUDENTS' => 'Alumnos',
        'TEACHERS' => 'Docentes',
        'COURSES' => 'Cursos',
        'QUESTIONS' => 'Preguntas',
        'STORAGE_MB' => 'Espacio',
        // Lo más que hubo este mes. Pasarse no deja a nadie fuera de un examen: se avisa a la administración
        'EXAM_AT_ONCE' => 'Rinden un examen a la vez',
    ];

    /** Cantidades que se informan; no hay nada que contar todavía. */
    public const array AMOUNTS = ['AI_CREDITS' => 'Créditos de IA al mes'];

    /** Se tienen o no se tienen. */
    public const array FEATURES = [
        'CERTIFICATES' => 'Certificados',
        'SALES' => 'Venta de cursos',
        'OWN_BRAND' => 'Marca propia',
        'OWN_DOMAIN' => 'Dominio propio',
        'MOCKS' => 'Simulacros',
        'FAMILIES' => 'Familias',
        'SCORM' => 'Paquetes SCORM',
        'MATH' => 'Matemática e ingeniería',
        'MOODLE' => 'Conexión con Moodle',
        'EXPORT' => 'Exportar el banco',
        'GAMES' => 'Juegos que enseñan, explorar y decidir',
        'HEALTH' => 'Salud y trabajo',
    ];

    /** Llegaron después de los planes: un contrato que no los nombra los tiene. Va igual en app.plan_cap. */
    private const array SINCE = ['GAMES', 'HEALTH'];

    /** Todavía no funcionan. */
    private const array NOT_YET = ['OWN_DOMAIN'];

    /**
     * Lo que no se le ofrece ni se le cuenta a nadie. La IA, mientras el servidor no tenga su llave.
     *
     * @return list<string>
     */
    public static function notYet(): array
    {
        return [...self::NOT_YET, ...(config()->string('services.ai.key') === '' ? ['AI_CREDITS'] : [])];
    }

    /** @return list<string> */
    public static function all(): array
    {
        return array_keys([...self::COUNTED, ...self::AMOUNTS, ...self::FEATURES]);
    }

    /**
     * Lo que dice una lista de límites de una clave, aunque sea de antes de que existiera.
     *
     * @param  array<string, int|null>  $limits
     */
    public static function in(array $limits, string $key): ?int
    {
        return array_key_exists($key, $limits) ? $limits[$key] : (in_array($key, self::SINCE, true) ? 1 : 0);
    }

    /**
     * La misma lista con los grupos que llegaron después, para compararla con una de hoy.
     *
     * @param  array<string, int|null>  $limits
     * @return array<string, int|null>
     */
    public static function complete(array $limits): array
    {
        return [...array_fill_keys(self::SINCE, 1), ...$limits];
    }

    public static function name(string $key): string
    {
        return [...self::COUNTED, ...self::AMOUNTS, ...self::FEATURES][$key] ?? $key;
    }

    /** Qué pasó y qué se puede hacer. */
    public static function sentence(string $key, int $limit): string
    {
        if (isset(self::FEATURES[$key])) {
            return 'Tu plan no incluye «'.self::FEATURES[$key].'». Lo que ya tienes sigue igual.';
        }
        $n = number_format($limit);

        return match ($key) {
            'STUDENTS' => "Este mes ya entraron los $n alumnos que trae tu plan, y no se pueden crear más cuentas. Quien ya tiene la suya sigue entrando. Cambia de plan para agregar más.",
            'TEACHERS' => "Tu plan llega hasta $n ".($limit === 1 ? 'docente' : 'docentes').'. Suspende una cuenta que ya no se use o cambia de plan.',
            'COURSES' => "Tu plan llega hasta $n ".($limit === 1 ? 'curso' : 'cursos').'. Archiva uno o cambia de plan.',
            'QUESTIONS' => "Tu plan llega hasta $n preguntas y no caben más. Archiva las que no uses o cambia de plan.",
            'STORAGE_MB' => 'Se llenó el espacio de tu plan ('.self::amount($key, $limit).'). Borra archivos que no uses o cambia de plan.',
            default => "Tu plan llega hasta $n.",
        };
    }

    /** «1.5 GB», «150». */
    public static function amount(string $key, int $value): string
    {
        return $key !== 'STORAGE_MB' ? number_format($value)
            : ($value >= 1024 ? rtrim(rtrim(number_format($value / 1024, 1), '0'), '.').' GB' : number_format($value).' MB');
    }
}
