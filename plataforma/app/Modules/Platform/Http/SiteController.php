<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\LandingData;
use App\Modules\Platform\Infrastructure\SitePages;
use Illuminate\Http\Response;

/**
 * Cada página del sitio de ventas llega con su título, su descripción, su vista previa y sus datos: el visitante ve algo
 * antes de que cargue la interfaz, y quien recibe el enlace sabe qué es. Solo en producción: en desarrollo las sirve Vite.
 */
final readonly class SiteController
{
    /** Las direcciones que responde. Las mismas están en docker/prod/Caddyfile. */
    public const string PATHS = 'soluciones(/[a-z-]+)?|como-funciona|plataforma|videos|actividades|precios|blog(/[a-z0-9-]+)?|nosotros|marca|contacto|ayuda|ingresar|recuperar-acceso|solicitar-demo|terminos|privacidad|comprobar-certificado|prueba|docentes|crear-cuenta|estado|libro-de-reclamaciones';

    public function __construct(private LandingData $data, private SitePages $pages) {}

    public function __invoke(string $path = ''): Response
    {
        $file = resource_path('site/index.html');
        abort_unless(is_file($file), 404);
        $landing = $this->data->all();
        $page = $this->pages->find("/$path", $landing);
        $site = rtrim(config()->string('app.url'), '/');

        $title = $page['title'] ?? 'Esta página no existe';
        $description = $page['description'] ?? 'Revisa la dirección o vuelve al inicio.';
        $image = $page['image'] ?? SitePages::SHARED;
        $full = $path === '' ? "NexoSkill: $title" : "$title · NexoSkill";
        $head = '<title>'.e($full).'</title>';
        foreach (['name="description"' => $description, 'property="og:site_name"' => 'NexoSkill', 'property="og:locale"' => 'es_PE', 'property="og:type"' => str_starts_with($path, 'blog/') ? 'article' : 'website',
            'property="og:title"' => $title, 'property="og:description"' => $description, 'property="og:url"' => "$site/$path", 'property="og:image"' => $site.$image, 'name="twitter:card"' => 'summary_large_image'] as $name => $content) {
            $head .= "\n    <meta $name content=\"".e($content).'" />';
        }
        $head .= "\n    <link rel=\"canonical\" href=\"".e("$site/$path").'" />';
        // Dentro de una página, un «</script>» en un texto cerraría la etiqueta: por eso van codificados
        $head .= "\n    <script type=\"application/json\" id=\"site-data\">".json_encode($landing, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP).'</script>';

        $first = view()->file(resource_path('site/first.blade.php'), ['home' => $path === '', 'title' => $title, 'description' => $description, 'text' => $page['text'] ?? []])->render();
        $html = strtr((string) file_get_contents($file), ['<title>Aula virtual</title>' => $head, '<link rel="icon" href="data:," />' => '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />', '<div id="root"></div>' => "<div id=\"root\">$first</div>"]);

        return new Response($html, $page === null ? 404 : 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache', 'X-Robots-Tag' => $page === null ? 'noindex' : 'all']);
    }
}
