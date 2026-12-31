<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\CourseBrief;
use App\Modules\Ai\Application\Credits;
use App\Modules\Ai\Application\MaterialOrder;
use App\Modules\Ai\Application\QuestionOrder;
use App\Modules\Ai\Application\QuestionShapes;
use App\Modules\Ai\Application\WriteMaterial;
use App\Modules\Ai\Application\WriteQuestions;
use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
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

    public function __construct(private Credits $credits, private CurrentPerson $me, private WrittenQuestions $bank, private Plan $plan) {}

    public function questions(Request $request, TenantContext $context): JsonResponse
    {
        $request->validate([
            'key' => ['required', 'uuid'], 'bank_id' => ['required', 'uuid'], 'topic_id' => ['nullable', 'uuid'],
            'topic' => ['required_without:topic_id', 'nullable', 'string', 'max:140'], 'level' => ['required', 'integer', 'between:1,5'],
            'count' => ['required', Rule::in(self::COUNTS)], 'kinds' => ['required', 'array', 'list', 'min:1'], 'kinds.*' => ['distinct', Rule::in(QuestionShapes::KINDS)],
            'material' => ['nullable', 'string', 'max:'.self::MATERIAL],
        ], [
            'topic.*' => 'Escribe la categoría, de hasta 140 letras.', 'topic_id.*' => 'Elige una categoría del banco.', 'level.*' => 'Elige un nivel del 1 al 5.', 'count.*' => 'Elige cuántas preguntas.',
            'kinds.*' => 'Elige al menos un tipo.', 'material.*' => 'El material admite hasta '.number_format(self::MATERIAL).' letras.',
        ]);
        $topicId = $request->filled('topic_id') ? $request->string('topic_id')->value() : null;
        $place = $this->bank->place($request->string('bank_id')->value(), $topicId);
        $topic = $topicId === null ? $request->string('topic')->squish()->value() : $place['topic'];
        if ($topic === '') {
            throw ValidationException::withMessages(['topic' => 'Escribe la categoría, de hasta 140 letras.']);
        }
        /** @var list<string> $kinds */
        $kinds = array_values($request->array('kinds'));
        // Antes de pedirlas: si no, se cobrarían y no se podrían guardar
        if (array_intersect($kinds, ['quantity', ...array_diff(QuestionShapes::MATH, ['numeric', 'tangent'])]) !== [] && ! $this->plan->allows('MATH')) {
            throw ValidationException::withMessages(['kinds' => 'Tu plan no incluye las preguntas de matemáticas. Elige otros tipos.']);
        }
        if (array_intersect($kinds, QuestionShapes::GAMES) !== [] && ($why = $this->plan->refusal('GAMES')) !== null) {
            throw ValidationException::withMessages(['kinds' => "$why Elige otros tipos."]);
        }
        $order = new QuestionOrder($request->string('bank_id')->value(), $topicId, $topic, $request->integer('level'), $request->integer('count'), $kinds, $request->string('material')->value());

        $job = $this->credits->reserve($request->string('key')->value(), 'QUESTIONS', ['QUESTION' => $order->count], Str::limit("Preguntas: $topic", 137), $place['course_id']);
        if ($job['is_new']) {
            dispatch(new WriteQuestions((string) $context->tenantId(), $this->me->id(), $job['id'], $order));
        }

        return new JsonResponse(['data' => ['id' => $job['id']]], 201);
    }

    /** Un material para un curso. El borrador vuelve con el pedido: agregarlo es cosa de quien lo lee. */
    public function material(Request $request, TenantContext $context, CourseDirectory $courses): JsonResponse
    {
        $request->validate([
            'key' => ['required', 'uuid'], 'course_id' => ['required', 'uuid'], 'kind' => ['required', Rule::in(array_keys(MaterialOrder::KINDS))], 'topic' => ['required', 'string', 'min:3', 'max:140'],
            'audience' => ['required', 'string', 'max:60'], 'length' => ['required', Rule::in(array_keys(CourseBrief::LENGTHS))], 'material' => ['nullable', 'string', 'max:'.self::MATERIAL],
            'drawings' => ['nullable', 'array', 'max:120'], 'drawings.*' => ['string', 'max:60', 'regex:/^[\p{L}\p{N} ,.()-]+$/u'],
        ], ['kind.*' => 'Elige qué necesitas.', 'topic.*' => 'Escribe el tema, de hasta 140 letras.', 'audience.*' => 'Elige para quién es.', 'length.*' => 'Elige una extensión.', 'material.*' => 'El material admite hasta '.number_format(self::MATERIAL).' letras.']);
        $course = $request->string('course_id')->value();
        $courses->authorize($course);
        /** @var key-of<MaterialOrder::KINDS> $kind */
        $kind = $request->string('kind')->value();
        /** @var 'SHORT'|'MEDIUM'|'LONG' $length */
        $length = $request->string('length')->value();
        /** @var array<string, string> $drawings */
        $drawings = array_filter($request->array('drawings'), fn (int|string $code): bool => is_string($code) && preg_match('/^[a-z][a-z0-9-]{0,39}$/D', $code) === 1, ARRAY_FILTER_USE_KEY);
        $order = new MaterialOrder($kind, $request->string('topic')->squish()->value(), $request->string('audience')->squish()->value(), $length, $request->string('material')->value(), $drawings);
        $job = $this->credits->reserve($request->string('key')->value(), 'LESSON', [$length => 1], Str::limit("Material: {$order->topic}", 137), $course);
        if ($job['is_new']) {
            dispatch(new WriteMaterial((string) $context->tenantId(), $job['id'], $order));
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
        $result = $this->result($row);
        isset($result['bank_id']) || abort(409, 'Ese pedido ya no está guardado. Haz uno nuevo.');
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
            'discarded' => $result['discarded'] ?? [], 'checked' => $result['checked'] ?? true, 'material' => $result['material'] ?? null, 'exam' => $result['exam'] ?? null,
        ];
    }
}
