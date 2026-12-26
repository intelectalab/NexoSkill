<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Practice\Application\Contracts\LevelTests;
use App\Modules\Sales\Application\Offers;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «¿No sabes por dónde empezar?» de una categoría del catálogo. */
final readonly class LevelController
{
    public function __construct(private Offers $offers, private LevelTests $tests, private CurrentPerson $person, Features $features, ChildClassrooms $classrooms)
    {
        abort_if(! $features->sells() || $classrooms->isKeptFromPrices($person->id()), 404);
    }

    public function show(Request $request): JsonResponse
    {
        $category = self::category($request);

        return new JsonResponse(['data' => $this->tests->state($this->person->id(), $category, $this->courses($category))]);
    }

    public function start(Request $request): JsonResponse
    {
        $category = self::category($request);

        return new JsonResponse(['data' => $this->tests->start($this->person->id(), $category, $this->courses($category))]);
    }

    public function answer(Request $request, string $test, string $question): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->tests->answer($this->person->id(), $test, $question, $request->string('key')->value(), $response)]);
    }

    /** @return list<string> */
    private function courses(string $category): array
    {
        return $this->offers->inCategory($category) ?: abort(404);
    }

    private static function category(Request $request): string
    {
        $request->validate(['category' => ['required', 'string', 'max:60']], ['category.*' => 'Elige una categoría.']);

        return $request->string('category')->value();
    }
}
