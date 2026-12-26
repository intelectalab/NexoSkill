<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Lo que puede hacer una persona del equipo de NexoSkill. El rol «Dueño» los tiene todos, también los que se agreguen. */
final class TeamPermissions
{
    public const array ALL = [
        'institutions.view' => 'Ver las instituciones',
        'institutions.edit' => 'Crear, cambiar y suspender instituciones',
        'support' => 'Atender los tickets de sus áreas',
        'support.all' => 'Ver los tickets de todas las áreas',
        'support.setup' => 'Cambiar las áreas, los tiempos y las respuestas guardadas',
        'complaints' => 'Responder el Libro de Reclamaciones',
        'leads' => 'Ver y atender el CRM',
        'site' => 'Cambiar el sitio web y el blog',
        'team' => 'Invitar al equipo y dar roles',
    ];
}
