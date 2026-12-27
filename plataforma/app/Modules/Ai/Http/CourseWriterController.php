<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\CourseBrief;
use App\Modules\Ai\Application\CourseDrafts;
use App\Modules\Ai\Application\CourseReview;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Crear un curso con IA: pedir los temas, corregirlos, escribirlos, y después leer lo escrito antes de usarlo. */
final readonly class CourseWriterController
{
    public const array COUNTS = [2, 3, 4, 5, 6, 8];

    public const array QUESTIONS = [0, 3, 5, 8];

    public function __construct(private CourseDrafts $drafts, private CurrentPerson $me) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->drafts->show()]);
    }

    public function start(Request $request): JsonResponse
    {
        $story = $this->isStory();
        $request->validate([
            'key' => ['required', 'uuid'], 'title' => ['required', 'string', 'max:140'], 'audience' => ['required', 'string', 'max:60'], 'level' => [$story ? 'nullable' : 'required', 'integer', 'between:1,3'],
            'count' => ['required', Rule::in(self::COUNTS)], 'length' => ['required', Rule::in(array_keys(CourseBrief::LENGTHS))], 'questions' => [$story ? 'nullable' : 'required', Rule::in(self::QUESTIONS)],
            'material' => ['nullable', 'string', 'max:'.WriterController::MATERIAL],
        ], [
            'title.*' => 'Escribe de qué trata el curso, en hasta 140 letras.', 'audience.*' => 'Elige para quién es.', 'level.*' => 'Elige un nivel.', 'count.*' => 'Elige cuántos temas.',
            'length.*' => 'Elige un largo.', 'questions.*' => 'Elige cuántas preguntas.', 'material.*' => 'El material admite hasta '.number_format(WriterController::MATERIAL).' letras.',
        ]);
        /** @var 'SHORT'|'MEDIUM'|'LONG' $length */
        $length = $request->string('length')->value();
        $questions = $story ? 0 : $request->integer('questions');
        $this->demandBank($questions > 0);
        $this->drafts->start($request->string('key')->value(), $request->string('title')->squish()->value(),
            new CourseBrief($request->string('audience')->squish()->value(), $story ? 1 : $request->integer('level'), $request->integer('count'), $length, $questions, $request->string('material')->value(), $story));

        return new JsonResponse(['data' => $this->drafts->show()], 201);
    }

    public function example(): JsonResponse
    {
        $this->demandBank(! $this->isStory());
        $this->drafts->example($this->isStory());

        return new JsonResponse(['data' => $this->drafts->show()], 201);
    }

    public function write(Request $request): JsonResponse
    {
        $clean = $request->validate([
            'title' => ['required', 'string', 'max:140'], 'topics' => ['required', 'array', 'list', 'max:'.CourseDrafts::TOPICS], 'topics.*.title' => ['required', 'string', 'max:140'],
            'topics.*.aim' => ['nullable', 'string', 'max:200'], 'topics.*.from' => ['nullable', 'integer', 'between:1,'.CourseDrafts::TOPICS],
        ], ['title.*' => 'Escribe el nombre del curso, de hasta 140 letras.', 'topics.*.title.*' => 'Escribe el título de cada tema, de hasta 140 letras.', 'topics.*.aim.*' => 'Hasta 200 letras.', 'topics.*' => 'Deja al menos un tema, y hasta '.CourseDrafts::TOPICS.'.']);
        $this->drafts->write(Str::squish($clean['title']), array_map(fn (array $t): array => ['title' => Str::squish($t['title']), 'aim' => Str::squish($t['aim'] ?? ''), 'from' => isset($t['from']) ? (int) $t['from'] : null], array_values($clean['topics'])));

        return new JsonResponse(['data' => $this->drafts->show()]);
    }

    public function retry(): JsonResponse
    {
        $this->drafts->retry();

        return new JsonResponse(['data' => $this->drafts->show()]);
    }

    public function finish(): JsonResponse
    {
        return new JsonResponse(['data' => ['course_id' => $this->drafts->finish()]], 201);
    }

    public function discard(): Response
    {
        $this->drafts->discard();

        return new Response(status: 204);
    }

    public function review(string $course, CourseReview $review): JsonResponse
    {
        return new JsonResponse(['data' => $review->of($course)]);
    }

    public function approve(Request $request, string $item, CourseReview $review): Response
    {
        /** @var array{title: string, text?: string|null, questions?: list<array<array-key, mixed>>|null} $clean */
        $clean = $request->validate(['title' => ['required', 'string', 'max:160'], 'text' => ['nullable', 'string', 'max:20000'], 'questions' => ['nullable', 'array', 'list', 'max:8'], 'questions.*' => ['array']],
            ['title.*' => 'Escribe un título, de hasta 160 letras.', 'text.*' => 'Es demasiado largo: hasta 20 000 letras.', 'questions.*' => 'Hasta 8 preguntas.']);
        $this->demandBank(($clean['questions'] ?? []) !== []);
        $review->approve($item, $clean);

        return new Response(status: 204);
    }

    public function reject(string $item, CourseReview $review): Response
    {
        $review->discard($item);

        return new Response(status: 204);
    }

    /** Sus preguntas entran al banco: sin ese permiso, el curso se pide sin preguntas. */
    private function demandBank(bool $asks): void
    {
        abort_if($asks && ! $this->me->may('bank.edit'), 403, 'Tu rol no permite crear preguntas. Elige «Ninguna».');
    }

    private function isStory(): bool
    {
        return DB::table('tenant_settings')->value('level') === 'KINDER';
    }
}
