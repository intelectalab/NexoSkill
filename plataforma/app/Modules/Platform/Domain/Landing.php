<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Lo que dice la portada mientras nadie la edite. */
final class Landing
{
    public const int MAX_PLANS = 4;

    public const int MAX_QUESTIONS = 12;

    public const int MAX_QUOTES = 6;

    public const int MAX_LEGAL = 30000;

    /** Las partes que se pueden ocultar. */
    public const array SECTIONS = ['tour', 'steps', 'course', 'solutions', 'try', 'plans', 'credits', 'posts', 'questions', 'closing'];

    /** Lo que todavía no funciona: no se menciona hasta que el equipo lo active aquí. */
    public const array PROMISES = ['scorm', 'moodle', 'domain', 'account', 'topics', 'levels', 'export', 'invoices', 'ai', 'playtime', 'proctor', 'trial', 'teachers'];

    public const array DEFAULT = [
        'title' => 'El aula virtual de tu institución, con tu marca',
        // {tipos} es cuántos tipos de actividad hay: se cuentan solos
        'subtitle' => 'Cursos, evaluaciones y certificados en una plataforma propia, con {tipos} tipos de actividad para aprender haciendo.',
        'first_button' => 'Solicitar demo',
        'second_button' => 'Cómo funciona',
        'notice' => null,
        'video_url' => null,
        'contact_email' => null,
        'contact_phone' => null,
        'whatsapp' => null,
        // Vacíos no se muestran: los precios y las opiniones los escribe el equipo
        'plans' => [],
        'questions' => [
            ['title' => '¿Mis alumnos entran por esta página?', 'text' => 'No. Entran por la dirección de tu institución, con tu logo. Aquí solo encuentran el enlace si lo olvidaron.'],
            ['title' => '¿Quién crea a los alumnos?', 'text' => 'Tú. Los registras uno por uno o con una lista, cobras la inscripción como ya lo haces y les das acceso a sus cursos.'],
        ],
        // Las de la página de precios
        'plan_questions' => [
            ['title' => '¿NexoSkill cobra comisión por lo que vendo?', 'text' => 'No. El dinero de tus alumnos entra a tu cuenta.'],
            ['title' => '¿Mis alumnos le pagan a NexoSkill?', 'text' => 'No. El plan lo paga la institución. Lo que cobras a tus alumnos es tuyo y lo decides tú.'],
        ],
        'quotes' => [],
        // Los redacta o aprueba un abogado: sin texto, la página no se ofrece
        'terms' => null,
        'privacy' => null,
        'form' => true,
        'hidden' => [],
        'ready' => [],
    ];
}
