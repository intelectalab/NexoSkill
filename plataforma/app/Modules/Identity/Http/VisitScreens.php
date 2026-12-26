<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use Illuminate\Http\Request;

/**
 * Lo único que ve quien ayuda a distancia: cómo está armada el aula. Lo que no está en la lista no se abre, así que
 * una pantalla nueva nace cerrada. Nunca notas, respuestas, documentos ni personas.
 */
final class VisitScreens
{
    /** Lo que cada pantalla necesita para dibujarse, sin nada de nadie. */
    private const array QUIET = ['me/notices', 'institution/welcome', 'reminders'];

    private const array NAMED = [
        'courses' => 'los cursos', 'courses/[0-9a-f-]{36}' => 'el contenido de un curso', 'paths' => 'las rutas',
        'certificate-templates' => 'los modelos de certificado', 'grade-scales' => 'la escala de notas', 'campuses' => 'las sedes', 'roles' => 'los roles y permisos',
        'institution/details' => 'los datos de la institución', 'institution/plan' => 'el plan y consumo', 'institution/web' => 'la página pública',
        'automatic-mails' => 'los correos automáticos',
    ];

    /** @return string|false|null qué se abrió; false: no se muestra; null: se muestra y no hace falta anotarlo */
    public static function of(Request $request): string|false|null
    {
        if (! $request->isMethodSafe()) {
            return false;
        }
        $path = substr($request->path(), strlen('api/v1/'));
        if (in_array($path, self::QUIET, true)) {
            return null;
        }
        foreach (self::NAMED as $pattern => $name) {
            if (preg_match("#^$pattern$#D", $path) === 1) {
                return $name;
            }
        }

        return false;
    }
}
