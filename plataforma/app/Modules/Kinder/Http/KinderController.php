<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Http;

use App\Modules\Kinder\Application\DayBook;
use App\Modules\Kinder\Application\Today;
use App\Modules\Kinder\Domain\Area;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final readonly class KinderController
{
    public function __construct(private DayBook $book, private Today $today) {}

    public function today(): JsonResponse
    {
        return new JsonResponse(['data' => $this->today->show()]);
    }

    public function day(Request $request, string $course): JsonResponse
    {
        $request->validate(['day' => ['nullable', 'date_format:Y-m-d']]);

        return new JsonResponse(['data' => $this->book->day($course, $request->string('day')->value() ?: null)]);
    }

    public function save(Request $request, string $course): JsonResponse
    {
        $request->validate([
            'day' => ['required', 'date_format:Y-m-d'], 'send' => ['required', 'boolean'], 'notes' => ['required', 'array', 'max:500'], 'notes.*.student_id' => ['required', 'uuid', 'distinct'],
            'notes.*.ate' => ['required', 'in:ALL,SOME,NONE'], 'notes.*.rested' => ['required', 'boolean'], 'notes.*.mood' => ['required', 'in:HAPPY,CALM,TIRED'], 'notes.*.note' => ['nullable', 'string', 'max:300'],
        ], ['day.*' => 'Elige el día.', 'notes.*.note.*' => 'La nota va en hasta 300 letras.', 'notes.required' => 'Ese día no hay niños en la lista.', 'notes.*' => 'Completa a cada niño.']);
        /** @var list<array{student_id: string, ate: string, rested: bool, mood: string, note?: string|null}> $notes */
        $notes = $request->input('notes');
        $this->book->save($course, $request->string('day')->value(), array_map(fn (array $n): array => [
            'student_id' => $n['student_id'], 'ate' => $n['ate'], 'rested' => (bool) $n['rested'], 'mood' => $n['mood'], 'note' => trim($n['note'] ?? '') ?: null], $notes), $request->boolean('send'));

        return $this->day($request, $course);
    }

    public function areas(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->book->areas($course)]);
    }

    public function assess(Request $request, string $course, string $student): JsonResponse
    {
        $request->validate(['levels' => ['present', 'array:'.implode(',', array_column(Area::cases(), 'value'))], 'levels.*' => ['required', Rule::in(['START', 'PROCESS', 'ACHIEVED'])], 'comment' => ['nullable', 'string', 'max:600']],
            ['comment.*' => 'El comentario va en hasta 600 letras.', 'levels.*' => 'Elige un nivel.']);
        /** @var array<string, string> $levels */
        $levels = $request->input('levels');
        $this->book->assess($course, $student, $levels, trim($request->string('comment')->value()) ?: null);

        return $this->areas($course);
    }
}
