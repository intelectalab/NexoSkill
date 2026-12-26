<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Kinder\Application\Games;
use App\Modules\Kinder\Application\PlayTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** «Jugar en casa»: lo que pidió su maestra y cuánto puede jugar, para la familia. */
final readonly class HomeGamesController
{
    public function __construct(private Guardianship $family, private Games $games, private PlayTime $time, private CurrentPerson $person) {}

    public function show(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->atHome($this->family->child($student)['id'])]);
    }

    public function limit(Request $request, string $student): JsonResponse
    {
        $child = $this->family->child($student)['id'];
        $request->validate(['minutes' => ['required', 'integer', Rule::in(PlayTime::CHOICES)]], ['minutes.*' => 'Elige un tiempo.']);
        $this->time->limit($child, $request->integer('minutes'), $this->person->id());

        return $this->show($student);
    }
}
