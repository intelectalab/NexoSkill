<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Credits;
use App\Modules\Ai\Application\QuestionOrder;
use App\Modules\Ai\Application\QuestionShapes;
use App\Modules\Ai\Application\WriteQuestions;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Pedirle preguntas a la IA, mirar cómo va el pedido y quedarse con las que sirven. */
final readonly class WriterController
{
    public const array COUNTS = [3, 4, 6, 8];

    public const int MATERIAL = 12000;

    public function __construct(private Credits $credits, private CurrentPerson $me, private WrittenQuestions $bank) {}

    public function questions(Request $request, TenantContext $context): JsonResponse
    {
        $request->validate([
            'key' => ['required', 'uuid'], 'bank_id' => ['required', 'uuid'], 'topic_id' => ['nullable', 'uuid'],
            'topic' => ['required_without:topic_id', 'nullable', 'string', 'max:140'], 'level' => ['required', 'integer', 'between:1,5'],
            'count' => ['required', Rule::in(self::COUNTS)], 'kinds' => ['required', 'array', 'list', 'min:1'], 'kinds.*' => ['distinct', Rule::in(QuestionShapes::KINDS)],
            'material' => ['nullable', 'string', 'max:'.self::MATERIAL],
        ], [
            'topic.*' => 'Escribe el tema, de hasta 140 letras.', 'topic_id.*' => 'Elige un tema del banco.', 'level.*' => 'Elige un nivel del 1 al 5.', 'count.*' => 'Elige cuántas preguntas.',
            'kinds.*' => 'Elige al menos un tipo.', 'material.*' => 'El material admite hasta '.number_format(self::MATERIAL).' letras.',
        ]);
        $topicId = $request->filled('topic_id') ? $request->string('topic_id')->value() : null;
        $place = $this->bank->place($request->string('bank_id')->value(), $topicId);
        $topic = $topicId === null ? $request->string('topic')->squish()->value() : $place['topic'];
        if ($topic === '') {
            throw ValidationException::withMessages(['topic' => 'Escribe el tema, de hasta 140 letras.']);
        }
        /** @var list<string> $kinds */
        $kinds = array_values($request->array('kinds'));
        $order = new QuestionOrder($request->string('bank_id')->value(), $topicId, $topic, $request->integer('level'), $request->integer('count'), $kinds, $request->string('material')->value());

        $job = $this->credits->reserve($request->string('key')->value(), 'QUESTIONS', ['QUESTION' => $order->count], Str::limit("Preguntas: $topic", 137), $place['course_id']);
        if ($job['is_new']) {
            dispatch(new WriteQuestions((string) $context->tenantId(), $this->me->id(), $job['id'], $order));
        }

        return new JsonResponse(['data' => ['id' => $job['id']]], 201);
    }

    public function show(string $job): JsonResponse
    {
        return new JsonResponse(['data' => $this->shown($this->job($job))]);
    }

    /** Se guarda la copia que quedó en el servidor, no lo que mande el navegador. */
    public function keep(Request $request, string $job): JsonResponse
    {
        $request->validate(['numbers' => ['required', 'array', 'list', 'min:1', 'max:20'], 'numbers.*' => ['integer', 'distinct']], ['numbers.*' => 'Marca al menos una pregunta.']);
        $row = $this->job($job);
        $result = $this->result($row) ?? abort(409, 'Ese pedido ya no está guardado. Haz uno nuevo.');
        $chosen = array_values(array_filter($result['questions'], fn (array $q): bool => in_array($q['ready']['number'], $request->input('numbers'), false)));
        if ($chosen === []) {
            throw ValidationException::withMessages(['numbers' => 'Marca al menos una pregunta.']);
        }
        $saved = $this->bank->keep($result['bank_id'], array_column($chosen, 'data'), $result['topic_id'], $result['topic'], $result['level']);

        return new JsonResponse(['data' => ['questions' => $saved]]);
    }

    /** Solo de quien lo pidió: la administración ve cuánto se gastó, no lo que se escribió. */
    private function job(string $id): stdClass
    {
        return DB::table('ai_jobs')->where('id', $id)->where('user_id', $this->me->id())->first() ?? abort(404);
    }

    /** @return array<string, mixed>|null */
    private function result(stdClass $job): ?array
    {
        return $job->result_json === null ? null : json_decode($job->result_json, true, flags: JSON_THROW_ON_ERROR);
    }

    /** @return array<string, mixed> */
    private function shown(stdClass $job): array
    {
        $result = $this->result($job);

        return [
            'id' => $job->id, 'done' => $job->status === 'SETTLED', 'charged' => $job->charged, 'problem' => $job->problem,
            'questions' => array_map(fn (array $q): array => [...$q['ready'], 'doubt' => $q['doubt']], $result['questions'] ?? []),
            'discarded' => $result['discarded'] ?? [], 'checked' => $result['checked'] ?? true,
        ];
    }
}
