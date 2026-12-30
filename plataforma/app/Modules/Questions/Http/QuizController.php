<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\RunQuiz;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/**
 * El alumno rinde un cuestionario. Para empezar tiene que estar abierto; una vez que empezó, nada lo saca:
 * sigue y entrega aunque el docente oculte el cuestionario o publique otra versión.
 *
 * @phpstan-import-type Config from RunQuiz
 */
final readonly class QuizController
{
    public function __construct(private RunQuiz $quiz, private CourseItems $items, private CurrentPerson $person) {}

    public function show(Request $request, string $course, string $item): JsonResponse
    {
        [$config, $closesAt] = $this->config($course, $item);

        return new JsonResponse(['data' => $this->quiz->overview($this->person->id(), $item, $config, $closesAt, $request->ip())]);
    }

    public function start(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['code' => ['nullable', 'string', 'max:40']], ['code.*' => 'Esa no es la clave.']);
        [$config, $closesAt] = $this->config($course, $item);
        $attempt = $this->quiz->start($this->person->id(), $course, $item, $config, $closesAt, $request->string('code')->value() ?: null, $request->ip());

        return new JsonResponse(['data' => $this->quiz->show($this->person->id(), $item, $attempt, $config, $closesAt)]);
    }

    public function attempt(string $course, string $item, string $attempt): JsonResponse
    {
        [$config, $closesAt] = rescue(fn (): array => $this->config($course, $item), [null, null], report: false);

        return new JsonResponse(['data' => $this->quiz->show($this->person->id(), $item, $attempt, $config, $closesAt)]);
    }

    public function save(Request $request, string $attempt, string $question): JsonResponse
    {
        $request->validate(['response' => ['present', 'nullable', 'array']]);
        /** @var array<array-key, mixed>|null $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->quiz->save($this->person->id(), $attempt, $question, $response)]);
    }

    public function check(Request $request, string $attempt, string $question): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['required', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->quiz->check($this->person->id(), $attempt, $question, $request->string('key')->value(), $response)]);
    }

    public function move(Request $request, string $attempt, string $question): JsonResponse
    {
        $request->validate(['turn' => ['required', 'integer', 'min:0'], 'move' => ['required', 'array']]);
        /** @var array<string, mixed> $move */
        $move = $request->input('move');

        return new JsonResponse(['data' => $this->quiz->move($this->person->id(), $attempt, $question, $request->integer('turn'), $move)]);
    }

    public function advance(Request $request, string $attempt): JsonResponse
    {
        $request->validate(['from' => ['required', 'integer', 'min:1']]);
        $this->quiz->advance($this->person->id(), $attempt, $request->integer('from'));

        return new JsonResponse(null, 204);
    }

    public function note(Request $request, string $attempt): JsonResponse
    {
        $request->validate(['kind' => ['required', 'in:LEFT,BACK,OFFLINE,ONLINE'], 'ago' => ['integer', 'between:0,86400']]);

        return new JsonResponse(['data' => $this->quiz->note($this->person->id(), $attempt, $request->string('kind')->value(), $request->integer('ago'))]);
    }

    public function record(Request $request, string $attempt, string $question): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:15360']], ['file.*' => 'No se pudo guardar la grabación. Graba de nuevo.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return new JsonResponse(['data' => ['id' => $this->quiz->record($this->person->id(), $attempt, $question, $file)]], 201);
    }

    public function finish(string $attempt): JsonResponse
    {
        $this->quiz->finish($this->person->id(), $attempt);

        return new JsonResponse(null, 204);
    }

    /** @return array{Config, string|null} */
    private function config(string $course, string $item): array
    {
        $open = $this->items->open($this->person->id(), $course, $item, 'QUIZ');
        /** @var Config $config */
        $config = $open['content'];

        return [$this->quiz->personal($this->person->id(), $item, $config), $open['closes_at']];
    }
}
