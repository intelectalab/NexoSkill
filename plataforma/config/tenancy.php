<?php

declare(strict_types=1);

$domain = env('APP_DOMAIN', 'nexoskill.localhost');

return [
    // Una institución abre en colegio.<domain> y también en <domain>/colegio. El equipo de NexoSkill, en admin.<domain>
    // y en <domain>/admin: «admin» está reservado y ninguna institución puede usarlo.
    'domain' => $domain,
    'admin_host' => "admin.$domain",

    // Cuál de las dos llevan los correos, los certificados y el panel: «rutas» o «subdominios»
    'institution_url' => env('INSTITUTION_URL', env('DIRECCIONES') === 'rutas' ? "https://$domain/{slug}" : "https://{slug}.$domain"),

    // Los paquetes SCORM traen código ajeno: se sirven en otro dominio, sin sesión ni datos del aula. Vacío: no se ofrecen
    'content_url' => rtrim((string) env('CONTENT_URL', ''), '/'),
];
