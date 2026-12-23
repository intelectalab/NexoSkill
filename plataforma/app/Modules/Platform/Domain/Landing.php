<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Lo que dice la portada mientras nadie la edite. */
final class Landing
{
    public const int MAX_FEATURES = 6;

    public const int MAX_PLANS = 4;

    public const int MAX_QUESTIONS = 12;

    public const int MAX_QUOTES = 6;

    public const array DEFAULT = [
        'title' => 'Resuelve uno y mira cómo se corrige',
        'subtitle' => 'Así practican los alumnos en NexoSkill: responden, ven al momento si acertaron y saben por qué.',
        'notice' => null,
        'features_title' => 'Qué encuentras aquí',
        'features' => [
            ['title' => 'Para alumnos', 'text' => 'Cursos, actividades que se corrigen al momento y práctica a tu ritmo.'],
            ['title' => 'Para docentes', 'text' => 'Arma tus cursos, revisa tareas y mira quién necesita ayuda.'],
            ['title' => 'Para los más pequeños', 'text' => 'Juegos con dibujos y voz. Entran tocando su dibujo.'],
        ],
        'contact_email' => null,
        'contact_phone' => null,
        // Vacíos no se muestran: los precios y las opiniones los escribe el equipo
        'plans' => [],
        'questions' => [],
        'quotes' => [],
        'form' => false,
    ];
}
