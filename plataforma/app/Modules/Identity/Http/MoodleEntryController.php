<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Modules\Lti\Application\Contracts\MoodleDoor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Cambia el código con que llegó de Moodle por su sesión, ya en su propia ventana. */
final readonly class MoodleEntryController
{
    public function __construct(private MoodleDoor $door, private PersonFinder $people, private SignedInPerson $signedIn) {}

    public function __invoke(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:100']]);
        $pass = $this->door->redeem($request->string('code')->value());
        $person = $pass === null ? null : $this->people->byId($pass['person']);
        if ($pass === null || $person === null || ! $person->canUseAccount()) {
            return new JsonResponse(['code' => 'MOODLE_STALE', 'message' => 'Este ingreso ya se usó o venció. Vuelve a tu curso de Moodle y ábrelo otra vez.'], 410);
        }
        $this->signedIn->open($request->session(), $person, moodle: $pass['platform']);

        return new JsonResponse(['data' => ['path' => $pass['path']]]);
    }
}
