<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Lo que dice la portada mientras nadie la edite. */
final class Landing
{
    public const int MAX_FEATURES = 6;

    public const array DEFAULT = [
        'title' => 'Tus clases, en un solo lugar',
        'subtitle' => 'Entra a tus cursos, resuelve actividades y mira cómo avanzas. Elige tu institución para empezar.',
        'notice' => null,
        'color' => '#1b57ad',
        'features_title' => 'Qué encuentras aquí',
        'features' => [
            ['title' => 'Para alumnos', 'text' => 'Cursos, actividades que se corrigen al momento y práctica a tu ritmo.'],
            ['title' => 'Para docentes', 'text' => 'Arma tus cursos, revisa tareas y mira quién necesita ayuda.'],
            ['title' => 'Para los más pequeños', 'text' => 'Juegos con dibujos y voz. Entran tocando su dibujo.'],
        ],
        'contact_email' => null,
        'contact_phone' => null,
    ];
}
