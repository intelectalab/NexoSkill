<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Preview;
use App\Modules\Questions\Application\QuestionAudio;
use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Questions\Application\QuestionList;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Application\SeveralQuestions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Para docentes y administradores: aquí sí viaja la respuesta correcta.
 *
 * @phpstan-import-type Filter from QuestionList
 */
final readonly class QuestionController
{
    public function __construct(private QuestionStore $questions, private Banks $banks) {}

    public function index(Request $request, string $bank, QuestionList $list): JsonResponse
    {
        $request->validate(['page' => ['nullable', 'integer', 'min:1']]);

        return new JsonResponse($list->page($bank, self::filter($request), max(1, $request->integer('page', 1))));
    }

    /** @return Filter */
    public static function filter(Request $request): array
    {
        $request->validate([
            'q' => ['nullable', 'string', 'max:100'], 'topic' => ['nullable', 'uuid'], 'subs' => ['nullable', 'boolean'], 'kind' => ['nullable', 'string', 'max:24'],
            'level' => ['nullable', 'integer', 'between:0,5'], 'status' => ['nullable', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])],
        ]);

        return [
            'q' => $request->string('q')->squish()->value(), 'topic' => $request->input('topic'), 'subs' => $request->boolean('subs', true), 'kind' => $request->input('kind'),
            'level' => $request->filled('level') ? $request->integer('level') : null, 'status' => $request->input('status'),
        ];
    }

    /** Las elegidas o, sin «question_ids», todas las que cumplen el filtro. */
    public function several(Request $request, string $bank, SeveralQuestions $several): JsonResponse
    {
        $request->validate([
            'do' => ['required', Rule::in(['publish', 'move', 'level', 'remove'])], 'question_ids' => ['nullable', 'array', 'list', 'max:500'], 'question_ids.*' => ['uuid', 'distinct'],
            'topic_id' => ['nullable', 'uuid'], 'to_level' => ['nullable', 'integer', 'between:1,5'],
        ], ['question_ids.*' => 'Elige hasta 500 preguntas.', 'to_level.*' => 'Elige un nivel del 1 al 5.']);
        set_time_limit(120);
        /** @var 'publish'|'move'|'level'|'remove' $what */
        $what = $request->input('do');
        /** @var list<string>|null $ids */
        $ids = $request->input('question_ids');

        return new JsonResponse(['data' => $several->run($bank, $what, $ids, self::filter($request), $request->input('topic_id'), $request->filled('to_level') ? $request->integer('to_level') : null)]);
    }

    public function undo(string $bank, string $import, SeveralQuestions $several): JsonResponse
    {
        set_time_limit(120);

        return new JsonResponse(['data' => $several->undo($bank, $import)]);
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

    /** Los textos de las opciones de las que se eligieron en un curso. */
    public function options(Request $request, string $course, QuestionList $list, CourseDirectory $courses): JsonResponse
    {
        $courses->authorize($course);
        $request->validate(['question_ids' => ['required', 'array', 'list', 'max:100'], 'question_ids.*' => ['uuid', 'distinct']], ['question_ids.*' => 'Elige hasta 100 preguntas.']);
        /** @var list<string> $ids */
        $ids = $request->input('question_ids');

        return new JsonResponse(['data' => $list->options($course, $ids)]);
    }

    public function show(string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->questions->show($question)]);
    }

    /** Para leerla: como la ve el alumno, con la respuesta y la explicación. */
    public function look(Request $request, string $question, Preview $preview, QuestionAudio $audio, QuestionImages $images, CurrentPerson $person): JsonResponse
    {
        $request->validate(['number' => ['nullable', 'integer', 'between:1,1000'], 'published' => ['nullable', 'boolean']]);

        return new JsonResponse(['data' => $preview->look($question, max(1, $request->integer('number', 1)), $request->boolean('published'),
            fn (array $shown): array => $images->linked($audio->linked($shown, $person->id()), $person->id()))]);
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
        $request->validate(['topic_id' => ['required', 'uuid']], ['topic_id.*' => 'Elige una categoría del banco general.']);
        $this->questions->makeGeneral($question, $place->course_id, $request->string('topic_id')->value());

        return new JsonResponse(null, 204);
    }

    /**
     * La pregunta como la recibirá el alumno, y su corrección si viene una respuesta. No guarda nada.
     * La semilla hace que las dos peticiones hablen de las mismas opciones. En un juego llegan todas las
     * jugadas hechas, cada una con su hora, y se vuelven a jugar desde el principio.
     */
    public function preview(Request $request, Preview $preview, QuestionAudio $audio, QuestionImages $images, CurrentPerson $person): JsonResponse
    {
        $request->validate(Preview::RULES);

        return new JsonResponse(['data' => $preview->of($request, function (array $version) use ($request, $audio, $images): void {
            if (($version['prompt']['audio']['id'] ?? null) !== QuestionAudio::SAMPLE) {
                $audio->check($version['prompt'], false);
            }
            $audio->checkClips((array) $request->input('content'), false, sample: true);
            $images->check($request->input('content'), sample: true);
            $images->check($version['prompt']['figures'] ?? [], sample: true);
        }, fn (array $shown): array => $images->linked($audio->linked($shown, $person->id()), $person->id()))]);
    }
}
