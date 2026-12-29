<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\Events\SeatFreed;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Lo que se decide al crear un curso y después en sus ajustes. Llega por partes: lo que no viene, no cambia.
 * Lo que describe al curso se publica con él; su categoría, las fechas, los cupos, la clave y sus pestañas rigen apenas se guardan.
 */
final readonly class CourseSetup
{
    private const array PUBLISHED = ['title', 'summary', 'sequential', 'level', 'drawing', 'world', 'difficulty', 'goals', 'mode', 'hours'];

    private const int MODULES = 40;

    public function __construct(private TenantContext $context, private CourseDraft $draft, private Categories $categories) {}

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed> columnas de `courses`, solo las que llegaron
     */
    public function read(array $data, bool $isNew): array
    {
        $day = ['nullable', 'date_format:Y-m-d'];
        $clean = validator($data, [
            'title' => [$isNew ? 'required' : 'filled', 'string', 'max:160'],
            'summary' => ['nullable', 'string', 'max:4000'],
            'sequential' => ['boolean'],
            'level' => ['nullable', Rule::enum(Level::class)],
            'drawing' => ['nullable', 'string', 'max:40', 'regex:/^[a-z][a-z-]*$/D'],
            'world' => ['nullable', 'integer', 'between:1,5'],
            'short_name' => ['nullable', 'string', 'max:30'],
            'category' => ['nullable', 'string', 'max:60'],
            'difficulty' => ['nullable', 'in:BASIC,MIDDLE,ADVANCED'],
            'goals' => ['nullable', 'string', 'max:2000'],
            'mode' => ['in:GUIDED,SELF,MOCKS'],
            'self_enroll' => ['boolean'], 'has_practice' => ['boolean'], 'has_ranking' => ['boolean'], 'has_mocks' => ['boolean'],
            'hours' => ['nullable', 'integer', 'between:1,2000'],
            'starts_on' => $day, 'ends_on' => $day, 'enroll_from' => $day, 'enroll_until' => $day,
            'access_days' => ['nullable', 'integer', 'between:1,3650'],
            'after_end' => ['in:DAYS,ALWAYS,CLOSED'],
            'after_days' => ['integer', 'between:1,3650'],
            'seats' => ['nullable', 'integer', 'between:1,100000'],
            'enroll_key' => ['nullable', 'string', 'between:4,40'],
        ], [
            'title.*' => 'Escribe el nombre del curso, de hasta 160 letras.', 'summary.*' => 'La presentación admite hasta 4000 letras.',
            'level.*' => 'Elige un nivel.', 'drawing.*' => 'Elige un dibujo.', 'world.*' => 'Elige un color.',
            'short_name.*' => 'El nombre corto admite hasta 30 letras.', 'category.*' => 'La categoría admite hasta 60 letras.', 'difficulty.*' => 'Elige un nivel.', 'goals.*' => 'Hasta 2000 letras.', 'mode.*' => 'Elige cómo se estudia.',
            'hours.*' => 'De 1 a 2000 horas.', 'access_days.*' => 'De 1 a 3650 días.', 'after_days.*' => 'De 1 a 3650 días.', 'seats.*' => 'De 1 a 100 000 cupos.',
            'enroll_key.*' => 'La clave lleva de 4 a 40 letras.', '*.date_format' => 'Elige una fecha.',
        ])->validate();

        foreach (['title', 'short_name', 'category', 'enroll_key'] as $field) {
            if (isset($clean[$field])) {
                $clean[$field] = trim((string) preg_replace('/\s+/u', ' ', $clean[$field])) ?: null;
            }
        }
        foreach (['summary', 'goals'] as $field) {
            if (isset($clean[$field])) {
                $clean[$field] = trim($clean[$field]) ?: null;
            }
        }
        if (array_key_exists('title', $clean) && $clean['title'] === null) {
            throw ValidationException::withMessages(['title' => 'Escribe el nombre del curso, de hasta 160 letras.']);
        }
        foreach (['sequential', 'self_enroll', 'has_practice', 'has_ranking', 'has_mocks'] as $field) {
            if (isset($clean[$field])) {
                $clean[$field] = (bool) $clean[$field];
            }
        }
        // Un curso que solo tiene simulacros siempre los muestra
        if (($clean['mode'] ?? null) === 'MOCKS') {
            $clean['has_mocks'] = true;
        }

        return $clean;
    }

    /** @param array<string, mixed> $data */
    public function save(string $courseId, array $data): void
    {
        $clean = $this->read($data, isNew: false);
        $more = validator($data, ['modules' => ['integer', 'between:1,'.self::MODULES], 'openings' => ['array', 'max:200'], 'openings.*' => ['nullable', 'date'],
            'gates' => ['array', 'max:200'], 'gates.*.with' => ['nullable', 'in:PREVIOUS,EARNED'], 'gates.*.percent' => ['required', 'integer', 'between:0,100']],
            ['gates.*.with' => 'Elige cómo se abre.', 'gates.*.percent' => 'De 0 a 100.', 'modules.*' => 'De 1 a '.self::MODULES.' módulos.', 'openings.*' => 'Elige una fecha y hora.'])->validate();

        DB::transaction(function () use ($courseId, $clean, $more): void {
            $now = (array) DB::table('courses')->where('id', $courseId)->lockForUpdate()->sole(['starts_on', 'ends_on', 'enroll_from', 'enroll_until']);
            self::inOrder([...$now, ...array_intersect_key($clean, $now)], array_keys($clean));
            $this->checkKey($courseId, $clean['enroll_key'] ?? null);
            $this->checkShortName($courseId, $clean['short_name'] ?? null);

            if ($clean !== []) {
                DB::table('courses')->where('id', $courseId)->update([...$clean,
                    ...(array_intersect(array_keys($clean), self::PUBLISHED) === [] ? [] : ['draft_changed_at' => DB::raw('clock_timestamp()')])]);
            }
            if (isset($more['modules'])) {
                $this->modules($courseId, (int) $more['modules']);
            }
            if (isset($more['openings'])) {
                $this->openings($courseId, $more['openings']);
            }
            if (isset($more['gates'])) {
                $this->gates($courseId, $more['gates']);
            }
            array_intersect(array_keys($clean), ['seats', 'enroll_from', 'enroll_until', 'enroll_key', 'ends_on']) === [] || event(new SeatFreed($courseId));
        });
    }

    /** A nombre de quien lo programa. Null: ya no se publica solo. */
    public function schedule(string $courseId, ?string $at): void
    {
        $when = $at === null ? null : Carbon::parse($at)->utc();
        if ($when !== null && $when->isPast()) {
            throw ValidationException::withMessages(['publish_at' => 'Elige un momento que todavía no pasa.']);
        }
        DB::table('courses')->where('id', $courseId)->update(['publish_at' => $when, 'publish_by' => $when === null ? null : $this->context->userId(), 'publish_problem' => null]);
    }

    /**
     * @param  array<string, mixed>  $dates
     * @param  array<array-key, string>  $sent
     */
    private static function inOrder(array $dates, array $sent): void
    {
        foreach ([['starts_on', 'ends_on', 'El curso no puede terminar antes de empezar.'], ['enroll_from', 'enroll_until', 'Las inscripciones no pueden cerrar antes de abrir.']] as [$from, $to, $message]) {
            if ($dates[$from] !== null && $dates[$to] !== null && $dates[$to] < $dates[$from]) {
                // En el campo que se acaba de tocar
                throw ValidationException::withMessages([in_array($to, $sent, true) ? $to : $from => $message]);
            }
        }
    }

    private function checkKey(string $courseId, ?string $key): void
    {
        if ($key !== null && DB::table('courses')->where('id', '<>', $courseId)->whereRaw('lower(enroll_key) = lower(?)', [$key])->exists()) {
            throw ValidationException::withMessages(['enroll_key' => 'Otro curso ya usa esa clave. Elige otra.']);
        }
    }

    private function checkShortName(string $courseId, ?string $name): void
    {
        if ($name !== null && DB::table('courses')->where('id', '<>', $courseId)->whereRaw('lower(short_name) = lower(?)', [$name])->exists()) {
            throw ValidationException::withMessages(['short_name' => 'Otro curso ya usa ese nombre corto. Elige otro.']);
        }
    }

    /** Agrega los que faltan, o quita del final los que están vacíos. */
    private function modules(string $courseId, int $wanted): void
    {
        /** @var list<string> $ids */
        $ids = DB::table('course_sections')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->pluck('id')->all();
        for ($n = count($ids) + 1; $n <= $wanted; $n++) {
            $this->draft->addSection($courseId, "Unidad $n");
        }
        foreach (array_reverse(array_slice($ids, $wanted)) as $id) {
            if (DB::table('course_items')->where('section_id', $id)->exists()) {
                throw ValidationException::withMessages(['modules' => 'Los últimos módulos ya tienen contenido. Quítalos desde Contenido.']);
            }
            $this->draft->deleteSection($id);
        }
    }

    /** @param array<string, string|null> $openings cuándo se abre cada módulo; el que no viene, desde el inicio */
    private function openings(string $courseId, array $openings): void
    {
        foreach (DB::table('course_sections')->where('course_id', $courseId)->pluck('id') as $id) {
            DB::table('course_sections')->where('id', $id)->update(['opens_at' => isset($openings[$id]) ? Carbon::parse($openings[$id])->utc() : null]);
        }
        DB::table('courses')->where('id', $courseId)->update(['draft_changed_at' => DB::raw('clock_timestamp()')]);
    }

    /** @param array<string, array{with: string|null, percent: int|string}> $gates cómo se abre cada módulo; el que no viene, para todos */
    private function gates(string $courseId, array $gates): void
    {
        /** @var list<string> $ids */
        $ids = DB::table('course_sections')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->pluck('id')->all();
        foreach ($ids as $n => $id) {
            // El primero no tiene anterior: si esperara a alguien, nadie podría empezar
            $this->draft->openAs($id, $n === 0 ? null : ($gates[$id]['with'] ?? null), (int) ($gates[$id]['percent'] ?? 60));
        }
        DB::table('courses')->where('id', $courseId)->update(['draft_changed_at' => DB::raw('clock_timestamp()')]);
    }

    /** @return list<string> las categorías de la institución, en su orden */
    public function categories(): array
    {
        return array_column($this->categories->shown(), 'name');
    }
}
