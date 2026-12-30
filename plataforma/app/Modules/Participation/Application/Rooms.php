<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\RateLimiter;

/** Quién puede entrar: el alumno matriculado, si el elemento se le abre, y quien edita el curso. */
final readonly class Rooms
{
    private const int POSTS_PER_MINUTE = 10;

    public function __construct(private CourseDirectory $courses, private CourseItems $items, private CourseProgress $progress, private CurrentPerson $person, private StudentDirectory $people) {}

    /** Detiene la petición si no puede entrar. */
    public function enter(string $courseId, string $itemId, string $type): Room
    {
        $me = $this->person->id();
        if ($this->person->role() === 'STUDENT') {
            $open = $this->items->open($me, $courseId, $itemId, $type);

            return new Room($courseId, $itemId, $me, false, $open['content'], $open['closed']);
        }

        $this->courses->authorize($courseId);
        abort_unless(($this->courses->items([$itemId])[$itemId]['type'] ?? null) === $type, 404);
        $content = self::contents($this->courses->lastPublished($courseId))[$itemId] ?? Room::refuse('NOT_PUBLISHED', 'Muestra el curso a tus alumnos para poder abrirlo.');

        return new Room($courseId, $itemId, $me, true, $content, false);
    }

    /** Cualquier elemento en el que su docente permite comentar. */
    public function commented(string $courseId, string $itemId): Room
    {
        foreach (array_merge([], ...array_column($this->courses->lastPublished($courseId)['sections'] ?? [], 'items')) as $item) {
            if ($item['id'] === $itemId && ($item['comments'] ?? false)) {
                return $this->enter($courseId, $itemId, $item['type']);
            }
        }
        abort(404);
    }

    /** Un mensaje más de esta persona. Alcanza para conversar y frena a quien quiera llenar el foro. */
    public function countPost(Room $room): void
    {
        $key = "posts|{$room->personId}";
        if (RateLimiter::tooManyAttempts($key, self::POSTS_PER_MINUTE)) {
            throw new HttpResponseException(new JsonResponse(['code' => 'TOO_MANY', 'message' => 'Escribiste muchos mensajes seguidos. Espera un minuto.'], 429));
        }
        RateLimiter::hit($key);
    }

    /** Ya participó: el elemento queda terminado. Después del cierre se puede ver, pero ya no cuenta. False: pide una nota a la que no llegó. */
    public function done(Room $room): bool
    {
        return $room->staff || $room->closed || $this->progress->complete($room->personId, $room->courseId, $room->itemId);
    }

    /** Con qué porcentaje se completa. Null: no pide una nota. */
    public function needed(Room $room): ?float
    {
        return $this->progress->needed($room->courseId, $room->itemId);
    }

    /**
     * Solo el nombre: ni correo ni código.
     *
     * @param  array<array-key, mixed>  $ids
     * @return array<string, array{name: string, staff: bool, me: bool}>
     */
    public function authors(array $ids): array
    {
        /** @var list<string> $ids */
        $ids = array_values(array_unique(array_filter($ids, is_string(...))));
        $students = array_flip($this->people->only($ids));

        $authors = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $authors[$id] = ['name' => "{$p['first_name']} {$p['last_name']}", 'staff' => ! isset($students[$id]), 'me' => $id === $this->person->id()];
        }

        return $authors;
    }

    /**
     * @param  array<string, mixed>|null  $snapshot
     * @return array<string, array<string, mixed>> lo publicado de cada elemento
     */
    public static function contents(?array $snapshot): array
    {
        return array_column(array_merge([], ...array_column($snapshot['sections'] ?? [], 'items')), 'content', 'id');
    }
}
