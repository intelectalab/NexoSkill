<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Http;

use App\Modules\Rewards\Application\ManageRewards;
use App\Modules\Rewards\Domain\BadgeRule;
use App\Modules\Rewards\Domain\Medal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final readonly class ManageController
{
    public function __construct(private ManageRewards $rewards) {}

    public function show(int $status = 200): JsonResponse
    {
        return new JsonResponse(['data' => $this->rewards->show()], $status);
    }

    public function storeChallenge(Request $request): JsonResponse
    {
        $this->rewards->saveChallenge(null, $this->challenge($request));

        return $this->show(201);
    }

    public function updateChallenge(Request $request, string $challenge): JsonResponse
    {
        $this->rewards->saveChallenge($challenge, $this->challenge($request));

        return $this->show();
    }

    public function publishChallenge(Request $request, string $challenge): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->rewards->publishChallenge($challenge, $request->boolean('on'));

        return $this->show();
    }

    public function removeChallenge(string $challenge): JsonResponse
    {
        $this->rewards->removeChallenge($challenge);

        return $this->show();
    }

    public function storeBadge(Request $request): JsonResponse
    {
        $this->rewards->saveBadge(null, $this->badge($request));

        return $this->show(201);
    }

    public function updateBadge(Request $request, string $badge): JsonResponse
    {
        $this->rewards->saveBadge($badge, $this->badge($request));

        return $this->show();
    }

    public function removeBadge(string $badge): JsonResponse
    {
        $this->rewards->removeBadge($badge);

        return $this->show();
    }

    /** @return array{title: string, description: string, topic_ids: list<string>, level: int, questions: int, goal: int, minutes: int|null, points: int, badge: array{name: string, drawing: string, color: int}} */
    private function challenge(Request $request): array
    {
        $request->validate([
            'title' => ['required', 'string', 'max:50'], 'description' => ['nullable', 'string', 'max:120'],
            'topic_ids' => ['required', 'array', 'list', 'max:4'], 'topic_ids.*' => ['uuid', 'distinct'],
            'level' => ['required', 'integer', 'between:1,5'], 'questions' => ['required', 'integer', 'between:3,20'], 'goal' => ['required', 'integer', 'between:10,100'],
            'minutes' => ['nullable', 'integer', 'between:1,60'], 'points' => ['required', 'integer', 'between:0,500'],
            'badge.name' => ['required', 'string', 'max:40'], 'badge.drawing' => ['required', Rule::in(Medal::DRAWINGS)], 'badge.color' => ['required', 'integer', 'between:1,'.Medal::COLORS],
        ], [
            'title.*' => 'Escribe un nombre, en hasta 50 letras.', 'description.*' => 'Usa hasta 120 letras.', 'topic_ids.*' => 'Elige de 1 a 4 categorías.', 'level.*' => 'Elige un nivel.',
            'questions.*' => 'Escribe un número de 3 a 20.', 'goal.*' => 'Escribe un número de 10 a 100.', 'minutes.*' => 'Escribe un número de 1 a 60, o déjalo vacío.', 'points.*' => 'Escribe un número de 0 a 500.',
            'badge.name.*' => 'Escribe el nombre de la insignia, en hasta 40 letras.', 'badge.*' => 'Elige un dibujo y un color.',
        ]);
        /** @var list<string> $topics */
        $topics = $request->input('topic_ids');

        return [
            'title' => trim($request->string('title')->value()), 'description' => trim($request->string('description')->value()), 'topic_ids' => $topics, 'level' => $request->integer('level'),
            'questions' => $request->integer('questions'), 'goal' => $request->integer('goal'), 'minutes' => $request->integer('minutes') ?: null, 'points' => $request->integer('points'),
            'badge' => ['name' => trim($request->string('badge.name')->value()), 'drawing' => $request->string('badge.drawing')->value(), 'color' => $request->integer('badge.color')],
        ];
    }

    /** @return array{name: string, description: string, drawing: string, color: int, rule: string, goal: int, course_id: string|null, active: bool} */
    private function badge(Request $request): array
    {
        $request->validate([
            'name' => ['required', 'string', 'max:40'], 'description' => ['nullable', 'string', 'max:160'], 'drawing' => ['required', Rule::in(Medal::DRAWINGS)], 'color' => ['required', 'integer', 'between:1,'.Medal::COLORS],
            'rule' => ['required', Rule::enum(BadgeRule::class)], 'goal' => ['required', 'integer', 'min:1', 'max:1000'], 'course_id' => ['nullable', 'uuid'], 'active' => ['required', 'boolean'],
        ], ['name.*' => 'Escribe un nombre, en hasta 40 letras.', 'description.*' => 'Usa hasta 160 letras.', 'drawing.*' => 'Elige un dibujo.', 'color.*' => 'Elige un color.', 'rule.*' => 'Elige por qué se gana.', 'goal.*' => 'Escribe un número desde 1.', 'course_id.*' => 'Elige un curso.']);

        return [
            'name' => trim($request->string('name')->value()), 'description' => trim($request->string('description')->value()), 'drawing' => $request->string('drawing')->value(), 'color' => $request->integer('color'),
            'rule' => $request->string('rule')->value(), 'goal' => $request->integer('goal'), 'course_id' => $request->string('course_id')->value() ?: null, 'active' => $request->boolean('active'),
        ];
    }
}
