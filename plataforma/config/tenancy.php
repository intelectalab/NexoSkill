<?php

declare(strict_types=1);

$domain = env('APP_DOMAIN', 'nexoskill.localhost');

return [
    // colegio.<domain> es el aula de «colegio»
    'domain' => $domain,

    // El equipo de NexoSkill entra por aquí. «admin» está reservado: ninguna institución puede usarlo.
    'admin_host' => "admin.$domain",
];
