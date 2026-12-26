<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\ItemType;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Una clase que se repite: se crean todas de una vez, cada una con su día, y después se cambian por separado. */
final readonly class RepeatClass
{
    public function __construct(private CourseDraft $draft, private Clock $clock) {}

    /** @param array<string, mixed> $data la primera clase y, en «repeat», cada cuánto y cuántas en total */
    public function __invoke(string $courseId, array $data): void
    {
        $shared = is_array($data['shared'] ?? null) ? $data['shared'] : [];
        $repeat = validator(['type' => $data['type'] ?? null, 'repeat' => $data['repeat'] ?? null, 'starts_at' => $shared['starts_at'] ?? null], [
            'type' => ['in:'.ItemType::Live->value],
            'starts_at' => ['required', 'date'],
            'repeat' => ['array'],
            'repeat.every' => ['required', 'in:WEEK,TWICE'],
            'repeat.times' => ['required', 'integer', 'between:2,40'],
            'repeat.second' => ['required_if:repeat.every,TWICE', 'nullable', 'date', 'after:starts_at'],
        ], [
            'starts_at.*' => 'Elige el día y la hora de la primera clase.',
            'repeat.times.*' => 'De 2 a 40 clases en total.',
            'repeat.second.*' => 'Elige el día de la segunda clase de la semana, después de la primera.',
        ])->validate();

        // En el reloj de la institución: la clase de las 7 sigue a las 7 aunque cambie la hora
        $zone = $this->clock->zone();
        $days = [Carbon::parse($repeat['starts_at'])->setTimezone($zone)];
        if ($repeat['repeat']['every'] === 'TWICE') {
            $days[] = Carbon::parse($repeat['repeat']['second'])->setTimezone($zone);
            if ($days[1]->gte($days[0]->copy()->addWeek())) {
                throw ValidationException::withMessages(['repeat.second' => 'Elige un día de la misma semana que la primera clase.']);
            }
        }
        DB::transaction(function () use ($courseId, $data, $shared, $repeat, $days): void {
            for ($n = 0; $n < (int) $repeat['repeat']['times']; $n++) {
                $day = $days[$n % count($days)]->copy()->addWeeks(intdiv($n, count($days)));
                $this->draft->saveItem($courseId, null, [...$data, 'title' => mb_substr(trim((string) ($data['title'] ?? '')), 0, 155).' '.($n + 1),
                    'shared' => [...$shared, 'starts_at' => $day->utc()->toIso8601String()]]);
            }
        });
    }
}
