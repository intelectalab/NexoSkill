<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Lti\Application\Choices;
use App\Modules\Lti\Application\Platforms;
use App\Modules\Lti\Application\RetryScores;
use App\Modules\Lti\Application\SendScores;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** «Conexión con Moodle» de la administración, y lo que un docente elige desde allá. */
final readonly class MoodleController
{
    public function __construct(private Platforms $platforms, private SendScores $scores, private Choices $choices) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->platforms->all()]);
    }

    public function invite(CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->platforms->invite($person->id()), 'hours' => Platforms::LINK_HOURS]], 201);
    }

    public function update(Request $request, string $platform): JsonResponse
    {
        $request->validate(['name' => ['sometimes', 'required', 'string', 'max:160'], 'open' => ['sometimes', 'required', 'boolean']], ['name.*' => 'Escribe un nombre de hasta 160 letras.']);
        $request->has('name') && $this->platforms->rename($platform, $request->string('name')->squish()->value());
        $request->has('open') && $this->platforms->open($platform, $request->boolean('open'));

        return $this->index();
    }

    public function scores(string $platform): JsonResponse
    {
        DB::table('lti_platforms')->where('id', $platform)->exists() || abort(404);

        return new JsonResponse(['data' => $this->scores->log($platform), 'total' => $this->scores->countLog($platform)]);
    }

    public function again(string $platform): JsonResponse
    {
        $count = $this->scores->again($platform);
        $count > 0 && RetryScores::dispatch();

        return new JsonResponse(['data' => ['count' => $count]]);
    }

    public function options(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:100']]);

        return new JsonResponse(['data' => $this->choices->options($request->string('code')->value())]);
    }

    public function choose(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:100'], 'course_id' => ['required', 'uuid'], 'item_id' => ['required', 'uuid']], ['item_id.*' => 'Elige una actividad.', 'course_id.*' => 'Elige un curso.']);
        $this->choices->choose($request->string('code')->value(), $request->string('course_id')->value(), $request->string('item_id')->value());

        return new JsonResponse(null, 204);
    }
}
