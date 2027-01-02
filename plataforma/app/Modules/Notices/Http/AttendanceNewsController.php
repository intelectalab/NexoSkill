<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Notices\Application\AttendanceNews;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Qué se le avisa a la familia de la asistencia, en toda la institución. */
final readonly class AttendanceNewsController
{
    public function __construct(private AttendanceNews $news) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->news->show()]);
    }

    public function update(Request $request): JsonResponse
    {
        $request->validate(['arrival' => ['required', 'boolean'], 'absence' => ['required', 'boolean']]);
        $this->news->save($request->boolean('arrival'), $request->boolean('absence'));

        return $this->show();
    }
}
