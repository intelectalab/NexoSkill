<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Limits;
use App\Modules\Ai\Domain\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** «Límites de la IA» y los avisos de riesgo. */
final readonly class LimitsController
{
    private const int MOST = 300;

    public function __construct(private Limits $limits) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->limits->show()]);
    }

    public function chat(Request $request): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->limits->chat($request->boolean('on'));

        return $this->show();
    }

    public function save(Request $request): JsonResponse
    {
        $phrase = ['nullable', 'string', 'max:'.Phrases::LONGEST];
        $most = 'max:'.self::MOST;
        $request->validate([
            'student_rules' => ['present', 'nullable', 'string', 'max:1000'], 'support' => ['required', 'string', 'max:1000'],
            'risk' => ['required', 'array', 'list', $most], 'risk.*' => $phrase,
            'lists' => ['present', 'array', 'list', 'max:200'], 'lists.*.words' => ['present', 'array', 'list', $most], 'lists.*.words.*' => $phrase,
            'lists.*.course_id' => ['nullable', 'uuid', 'prohibits:lists.*.category_id', Rule::exists('courses', 'id')], 'lists.*.category_id' => ['nullable', 'uuid', Rule::exists('course_categories', 'id')],
            'alert_to' => ['present', 'array', 'list', 'max:50'], 'alert_to.*' => ['uuid', 'distinct'],
        ], ['support.*' => 'Escribe el mensaje de apoyo, de hasta 1,000 letras.', 'student_rules.*' => 'Las reglas admiten hasta 1,000 letras.', 'risk.*.*' => 'Cada frase admite hasta 80 letras.', 'risk.*' => 'Escribe entre 1 y 300 frases.',
            'lists.*.words.*.*' => 'Cada palabra o frase admite hasta 80 letras.', 'lists.*.words.*' => 'Escribe hasta 300 palabras o frases.', 'lists.*.*' => 'Elige un curso o una categoría.']);
        $risk = Phrases::clean($request->array('risk'));
        $risk === [] && throw ValidationException::withMessages(['risk' => 'Deja al menos una frase: sin ninguna, no se avisa a nadie.']);

        /** @var array<string, array{course_id: string|null, category_id: string|null, words: list<string>}> $lists dos veces el mismo curso es una sola lista */
        $lists = [];
        foreach ($request->array('lists') as $list) {
            [$course, $category] = [$list['course_id'] ?? null, $list['category_id'] ?? null];
            $at = "$course|$category";
            $words = array_slice(Phrases::clean([...($lists[$at]['words'] ?? []), ...$list['words']]), 0, self::MOST);
            $words === [] || $lists[$at] = ['course_id' => $course, 'category_id' => $category, 'words' => $words];
        }
        /** @var list<string> $to */
        $to = $request->array('alert_to');
        $this->limits->save($request->string('student_rules')->trim()->value(), array_values($lists), $risk, $request->string('support')->trim()->value(), $to);

        return $this->show();
    }

    public function alerts(): JsonResponse
    {
        return new JsonResponse(['data' => $this->limits->alerts(), 'total' => $this->limits->countAlerts()]);
    }
}
