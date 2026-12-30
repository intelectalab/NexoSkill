<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Http;

use App\Modules\MockExams\Application\ManageMocks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/** @phpstan-import-type Exam from ManageMocks */
final readonly class ManageController
{
    private const int MOST_QUESTIONS = 200;

    public function __construct(private ManageMocks $mocks) {}

    public function show(Request $request): JsonResponse
    {
        $request->validate(['course' => ['required', 'uuid']]);

        return $this->list($request->string('course')->value());
    }

    public function store(Request $request): JsonResponse
    {
        $exam = self::exam($request);
        $this->mocks->save(null, $exam, $request->boolean('publish'));

        return $this->list($exam['course_id'], 201);
    }

    public function update(Request $request, string $mock): JsonResponse
    {
        $exam = self::exam($request);
        $this->mocks->save($mock, $exam, $request->boolean('publish'));

        return $this->list($exam['course_id']);
    }

    public function publish(Request $request, string $mock): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->mocks->publish($mock, $request->boolean('on'));

        return $this->list($this->mocks->courseOf($mock));
    }

    public function duplicate(string $mock): JsonResponse
    {
        $this->mocks->duplicate($mock);

        return $this->list($this->mocks->courseOf($mock), 201);
    }

    public function destroy(string $mock): JsonResponse
    {
        $this->mocks->remove($mock);

        return $this->list($this->mocks->courseOf($mock));
    }

    public function sample(string $mock): JsonResponse
    {
        return new JsonResponse(['data' => $this->mocks->sample($mock)]);
    }

    public function results(string $mock): JsonResponse
    {
        return new JsonResponse(['data' => $this->mocks->results($mock)]);
    }

    private function list(string $courseId, int $status = 200): JsonResponse
    {
        return new JsonResponse(['data' => $this->mocks->show($courseId)], $status);
    }

    /** @return Exam */
    private static function exam(Request $request): array
    {
        /** @var array{title: string, instructions?: string|null, course_id: string, penalty: int|float|string, pass?: int|float|string|null, minutes: int|string, attempts?: int|string|null, opens_at?: string|null, closes_at?: string|null, answers: string, show_rank: bool, areas: list<array{name: string, level: string, count: int|string, points: int|float|string, topics?: list<string>, questions?: list<string>}>} $in */
        $in = $request->validate([
            'title' => ['required', 'string', 'max:80'], 'instructions' => ['nullable', 'string', 'max:300'], 'course_id' => ['required', 'uuid'],
            'penalty' => ['required', 'numeric', 'between:0,20', 'decimal:0,2'], 'pass' => ['nullable', 'numeric', 'gt:0', 'max:100000', 'decimal:0,2'],
            'minutes' => ['required', 'integer', 'between:1,600'], 'attempts' => ['nullable', 'integer', 'between:1,10'],
            'opens_at' => ['nullable', 'date'], 'closes_at' => ['nullable', 'date', 'required_if:answers,CLOSE'], 'answers' => ['required', 'in:END,CLOSE,NEVER'], 'show_rank' => ['required', 'boolean'],
            'areas' => ['required', 'array', 'list', 'max:12'], 'areas.*.name' => ['required', 'string', 'max:40'], 'areas.*.level' => ['required', 'in:ANY,BASIC,MIDDLE,HIGH'],
            'areas.*.count' => ['required', 'integer', 'between:1,60'], 'areas.*.points' => ['required', 'numeric', 'between:0.25,100', 'decimal:0,2'],
            'areas.*.topics' => ['present', 'array', 'list', 'max:30'], 'areas.*.topics.*' => ['uuid'], 'areas.*.questions' => ['present', 'array', 'list', 'max:60'], 'areas.*.questions.*' => ['uuid'],
        ], [
            'title.*' => 'Escribe un nombre, en hasta 80 letras.', 'instructions.*' => 'Usa hasta 300 letras.', 'course_id.*' => 'Elige un curso.',
            'penalty.*' => 'Escribe un número de 0 a 20, con hasta 2 decimales.', 'pass.*' => 'Escribe un puntaje mayor que cero, o déjalo vacío.', 'minutes.*' => 'Escribe un número de 1 a 600.', 'attempts.*' => 'Elige cuántos intentos.',
            'opens_at.*' => 'Revisa esta fecha.', 'closes_at.required_if' => 'Para mostrar las respuestas al cerrar, pon cuándo cierra.', 'closes_at.*' => 'Revisa esta fecha.', 'answers.*' => 'Elige cuándo se ven.',
            'areas.required' => 'Agrega al menos un área.', 'areas.max' => 'Usa hasta 12 áreas.', 'areas.*.name.*' => 'Escribe el nombre del área, en hasta 40 letras.', 'areas.*.level.*' => 'Elige un nivel.',
            'areas.*.count.*' => 'Escribe un número de 1 a 60.', 'areas.*.points.*' => 'Escribe un número de 0.25 a 100.', 'areas.*.topics.*' => 'Elige hasta 30 categorías.', 'areas.*.questions.*' => 'Elige hasta 60 preguntas.',
        ]);
        $date = fn (?string $value): ?string => $value === null ? null : Carbon::parse($value)->utc()->toIso8601String();
        $areas = array_map(function (array $a): array {
            $questions = array_values(array_unique($a['questions'] ?? []));

            return ['name' => trim($a['name']), 'level' => $a['level'], 'points' => (float) $a['points'], 'questions' => $questions,
                // Elegidas una por una, los temas y la cantidad no cuentan
                'topics' => $questions === [] ? array_values(array_unique($a['topics'] ?? [])) : [], 'count' => $questions === [] ? (int) $a['count'] : count($questions)];
        }, $in['areas']);
        $exam = [
            'title' => trim($in['title']), 'instructions' => trim($in['instructions'] ?? ''), 'course_id' => $in['course_id'], 'penalty' => (float) $in['penalty'], 'pass' => isset($in['pass']) ? (float) $in['pass'] : null,
            'minutes' => (int) $in['minutes'], 'attempts' => isset($in['attempts']) ? (int) $in['attempts'] : null, 'opens_at' => $date($in['opens_at'] ?? null), 'closes_at' => $date($in['closes_at'] ?? null),
            'answers' => $in['answers'], 'show_rank' => $request->boolean('show_rank'), 'areas' => $areas,
        ];
        self::mustMakeSense($exam);

        return $exam;
    }

    /** @param Exam $exam */
    private static function mustMakeSense(array $exam): void
    {
        $wrong = [];
        foreach ($exam['areas'] as $k => $area) {
            if ($area['questions'] === [] && $area['topics'] === []) {
                $wrong["areas.$k.topics"] = 'Elige de qué categorías salen las preguntas.';
            }
        }
        if (array_sum(array_column($exam['areas'], 'count')) > self::MOST_QUESTIONS) {
            $wrong['areas'] = 'Un simulacro lleva hasta '.self::MOST_QUESTIONS.' preguntas.';
        }
        $max = array_sum(array_map(fn (array $a): float => $a['count'] * $a['points'], $exam['areas']));
        if ($exam['pass'] !== null && $exam['pass'] > $max) {
            $wrong['pass'] = "No puede pasar del puntaje máximo, que es $max.";
        }
        if ($exam['opens_at'] !== null && $exam['closes_at'] !== null) {
            $window = Carbon::parse($exam['opens_at'])->diffInMinutes(Carbon::parse($exam['closes_at']), false);
            if ($window <= 0) {
                $wrong['closes_at'] = 'Tiene que cerrar después de empezar.';
            } elseif ($window < $exam['minutes']) {
                $wrong['closes_at'] = 'Entre el inicio y el cierre hay menos minutos de los que dura: nadie tendría el tiempo completo.';
            }
        }
        if ($wrong !== []) {
            throw ValidationException::withMessages($wrong);
        }
    }
}
