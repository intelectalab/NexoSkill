<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\LiveClass;
use App\Modules\Participation\Application\Rooms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

final readonly class LiveClassController
{
    public function __construct(private Rooms $rooms, private LiveClass $class) {}

    public function show(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->class->show($this->rooms->enter($course, $item, 'LIVE'))]);
    }

    public function join(string $course, string $item): RedirectResponse
    {
        return $this->away($this->class->join($this->rooms->enter($course, $item, 'LIVE')));
    }

    public function recording(string $course, string $item): RedirectResponse
    {
        return $this->away($this->class->recording($this->rooms->enter($course, $item, 'LIVE')));
    }

    /** Sin guardar en ningún caché, y sin contarle a la otra página de qué curso se viene. */
    private function away(string $url): RedirectResponse
    {
        return new RedirectResponse($url, 302, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
    }
}
