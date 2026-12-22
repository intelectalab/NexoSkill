<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;

/** Un elemento publicado del curso y quien entró a él, ya autorizado. */
final readonly class Room
{
    /** @param array<string, mixed> $content lo que dice la versión publicada */
    public function __construct(public string $courseId, public string $itemId, public string $personId, public bool $staff, public array $content, public bool $closed) {}

    /** Para escribir, votar o responder. El personal puede seguir después del cierre. */
    public function requireOpen(): void
    {
        if ($this->closed && ! $this->staff) {
            self::refuse('ITEM_CLOSED', 'Ya cerró: puedes verlo, pero no participar.');
        }
    }

    public function requireStaff(): void
    {
        abort_unless($this->staff, 403);
    }

    public static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
