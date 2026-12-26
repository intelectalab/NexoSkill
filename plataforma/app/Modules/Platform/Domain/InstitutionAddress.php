<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** La dirección de una institución: su subdominio y su ruta. La base repite estas reglas. */
final class InstitutionAddress
{
    public const string PATTERN = '/^(?!..--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/D';

    public const array RESERVED = [
        'www', 'app', 'api', 'admin', 'demo', 'blog', 'mail', 'correo', 'soporte', 'ayuda', 'pagos', 'status',
        'estado', 'aulas', 'nexoskill', 'cuenta', 'cdn', 'static', 'assets', 'libro-de-reclamaciones',
        // Las páginas del sitio de ventas
        'soluciones', 'como-funciona', 'plataforma', 'videos', 'actividades', 'precios', 'nosotros', 'marca', 'contacto', 'ingresar',
        'recuperar-acceso', 'solicitar-demo', 'terminos', 'privacidad', 'comprobar-certificado', 'prueba', 'docentes', 'crear-cuenta',
    ];
}
