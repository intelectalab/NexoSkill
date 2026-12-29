-- La ayuda nombra las pantallas como el menú. Solo cambia el texto original: lo que el equipo ya escribió, queda.
-- Corre como nexo_owner, dentro de una migración de Laravel.

SET LOCAL ROLE nexo_platform;
UPDATE platform_help SET body = 'En «Logo y colores», dentro de «Configuración». Lo que cambias se ve en todas las pantallas de tu institución.'
    WHERE body = 'En «Marca». Lo que cambias se ve en todas las pantallas de tu institución.';
RESET ROLE;
