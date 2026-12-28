<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;

// Cada lugar con sesión tiene su guardia: aquí, el equipo de NexoSkill. Las personas de una institución llegan en S03.
return [

    'defaults' => ['guard' => 'platform', 'passwords' => null],

    'guards' => [
        'platform' => ['driver' => 'session', 'provider' => 'platform_admins'],
    ],

    'providers' => [
        'platform_admins' => ['driver' => 'eloquent', 'model' => PlatformAdmin::class],
    ],

    'passwords' => [],

    // Quién administra una institución solo con su contraseña: el identificador de una cuenta, o «todas». Vacío, nadie.
    // Al equipo de NexoSkill (/admin) no le toca: siempre confirma con su teléfono
    'without_phone' => env('SIN_AUTENTICADOR', ''),

];
