<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\ChangedCourses;
use App\Modules\Courses\Application\PublishChanges;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/** Después de guardar: si el curso está visible, sus alumnos ven el cambio enseguida. */
final readonly class KeepPublished
{
    public function __construct(private ChangedCourses $changed, private PublishChanges $publish, private CurrentPerson $person) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $ids = $this->changed->take();
        // Al compartir desde otra pantalla se elige ahí mismo si los alumnos lo ven ya. Una vista previa se deshizo: no cambió nada
        if ($ids === [] || $request->attributes->getBoolean('preview') || $response->getStatusCode() >= 400 || $request->is('*/share') || ! $this->person->may('courses.publish')) {
            return $response;
        }
        foreach ($ids as $id) {
            $done = ($this->publish)($id);
            if ($done === null || ! $response instanceof JsonResponse) {
                continue;
            }
            $body = $response->getData();
            // La respuesta se armó antes de publicar: se pone al día
            if ($body instanceof stdClass && ($body->data ?? null) instanceof stdClass && ($body->data->id ?? null) === $id && property_exists($body->data, 'has_changes')) {
                $body->data->has_changes = $done['version'] === null;
                $body->data->version = $done['version'] ?? $body->data->version ?? null;
                $body->data->publish_problem = $done['problem'];
                $response->setData($body);
            }
        }

        return $response;
    }
}
