<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Application\QuestionAudio;
use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Questions\Application\QuestionList;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Domain\Variants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Para docentes y administradores: aquí sí viaja la respuesta correcta. */
final readonly class QuestionController
{
    public function __construct(private QuestionStore $questions, private Banks $banks) {}

    public function index(Request $request, string $bank, QuestionList $list): JsonResponse
    {
        $request->validate([
            'q' => ['nullable', 'string', 'max:100'], 'topic' => ['nullable', 'uuid'], 'kind' => ['nullable', 'string', 'max:24'],
            'level' => ['nullable', 'integer', 'between:1,5'], 'status' => ['nullable', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])], 'page' => ['nullable', 'integer', 'min:1'],
        ]);

        return new JsonResponse($list->page($bank, [
            'q' => $request->string('q')->squish()->value(), 'topic' => $request->input('topic'), 'kind' => $request->input('kind'),
            'level' => $request->filled('level') ? $request->integer('level') : null, 'status' => $request->input('status'), 'page' => max(1, $request->integer('page', 1)),
        ]));
    }

    public function store(Request $request, string $bank): JsonResponse
    {
        $this->banks->authorize($bank);
        $id = $this->questions->save($bank, null, $request->all());

        return new JsonResponse(['data' => $this->questions->show($id)], 201);
    }

    public function publishMany(Request $request): JsonResponse
    {
        $request->validate(['question_ids' => ['required', 'array', 'list', 'max:100'], 'question_ids.*' => ['uuid', 'distinct']], ['question_ids.*' => 'Elige hasta 100 preguntas.']);
        /** @var list<string> $ids */
        $ids = $request->input('question_ids');
        $this->questions->publishMany($ids);

        return new JsonResponse(null, 204);
    }

    public function show(string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->questions->show($question)]);
    }

    public function update(Request $request, string $question): JsonResponse
    {
        $place = $this->questions->authorizeChange($question);
        $this->questions->save($place->bank_id, $question, $request->all());

        return new JsonResponse(['data' => $this->questions->show($question)]);
    }

    public function destroy(string $question): JsonResponse
    {
        $this->questions->authorizeChange($question);
        $this->questions->remove($question);

        return new JsonResponse(null, 204);
    }

    public function restore(string $question): JsonResponse
    {
        $this->questions->authorizeChange($question);
        $this->questions->restore($question);

        return new JsonResponse(null, 204);
    }

    public function makeGeneral(Request $request, string $question): JsonResponse
    {
        $place = $this->questions->authorizeChange($question);
        abort_if($place->course_id === null, 409);
        $request->validate(['topic_id' => ['required', 'uuid']], ['topic_id.*' => 'Elige un tema del banco general.']);
        $this->questions->makeGeneral($question, $place->course_id, $request->string('topic_id')->value());

        return new JsonResponse(null, 204);
    }

    /**
     * La pregunta como la recibirá el alumno, y su corrección si viene una respuesta. No guarda nada.
     * La semilla hace que las dos peticiones hablen de las mismas opciones. En un juego llegan todas las
     * jugadas hechas, cada una con su hora, y se vuelven a jugar desde el principio.
     */
    public function preview(Request $request, Judge $judge, QuestionAudio $audio, QuestionImages $images, CurrentPerson $person): JsonResponse
    {
        $request->validate(['seed' => ['required', 'integer', 'between:1,2000000000'], 'response' => ['nullable', 'array'], 'try' => ['nullable', 'integer', 'between:1,2'],
            'moves' => ['array', 'list', 'max:600'], 'moves.*.move' => ['present', 'array'], 'moves.*.at' => ['required', 'integer', 'min:0']]);
        $seed = $request->integer('seed');
        $version = Variants::pick($this->questions->compose($request->all(), $seed)['version'], $seed);
        if (($version['prompt']['audio']['id'] ?? null) !== QuestionAudio::SAMPLE) {
            $audio->check($version['prompt'], false);
        }
        $images->check($request->input('content'), sample: true);
        $shown = ['kind' => $version['kind'], 'prompt' => $images->linked($audio->linked($judge->present($version, $seed), $person->id()), $person->id())];

        if (Judge::isGame($version)) {
            /** @var list<array{move: array<array-key, mixed>, at: int}> $moves */
            $moves = $request->input('moves', []);
            $played = $judge->play($version, null, null, $seed, 0);
            foreach ($moves as $move) {
                $played = $judge->play($version, $played['state'], $move['move'], $seed, (int) $move['at']);
            }

            return new JsonResponse(['data' => [...$shown, 'board' => ['turn' => count($moves), ...$images->linked($played['view'], $person->id())],
                'result' => $played['over'] ? $judge->verdict($version, $played['state'], 1)['result'] : null]]);
        }

        /** @var array<array-key, mixed>|null $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => [...$shown, 'result' => $response === null ? null : $judge->check($version, $response, max(1, $request->integer('try', 1)))['result']]]);
    }
}
