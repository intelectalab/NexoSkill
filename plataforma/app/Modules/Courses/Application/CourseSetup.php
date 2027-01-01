<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\PublicCourses;
use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Courses\Domain\Events\SeatFreed;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Lo que se decide al crear un curso y después en sus ajustes. Llega por partes: lo que no viene, no cambia.
 * Lo que describe al curso se publica con él; su categoría, las fechas, los cupos, la clave y sus pestañas rigen apenas se guardan.
 */
final readonly class CourseSetup implements PublicCourses
{
    private const array PUBLISHED = ['title', 'summary', 'sequential', 'level', 'drawing', 'world', 'difficulty', 'goals', 'mode', 'hours'];

    private const int MODULES = 40;

    public function __construct(private TenantContext $context, private CourseDraft $draft, private Categories $categories, private AuditTrail $audit) {}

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
            // Sirve de punto de partida: no cambia nada para sus alumnos
            'is_template' => ['boolean'],
            // «Se muestra en la página pública» y «Destacarlo»: del curso, tenga o no un precio
            'is_public' => ['boolean'], 'is_featured' => ['boolean'],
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
            'short_name.*' => 'El código del curso admite hasta 30 letras.', 'category.*' => 'La categoría admite hasta 60 letras.', 'difficulty.*' => 'Elige un nivel.', 'goals.*' => 'Hasta 2000 letras.', 'mode.*' => 'Elige cómo se estudia.',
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
        isset($clean['category']) && $this->categories->checkNew($clean['category']);
        if (array_key_exists('title', $clean) && $clean['title'] === null) {
            throw ValidationException::withMessages(['title' => 'Escribe el nombre del curso, de hasta 160 letras.']);
        }
        foreach (['sequential', 'self_enroll', 'has_practice', 'has_ranking', 'has_mocks', 'is_template', 'is_public', 'is_featured'] as $field) {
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
            // El curso antiguo que nunca tuvo código sigue sin él hasta que alguien lo confirme; el que ya tiene, lo cambia pero no lo pierde
            if (array_key_exists('short_name', $clean) && $clean['short_name'] === null && DB::table('courses')->where('id', $courseId)->whereNotNull('short_name')->exists()) {
                throw ValidationException::withMessages(['short_name' => 'Escribe el código del curso.']);
            }
            $this->checkWays($courseId, $clean);

            if (isset($clean['is_public']) && $clean['is_public'] !== DB::table('courses')->where('id', $courseId)->value('is_public')) {
                $this->audit->note($clean['is_public'] ? 'course.on_web' : 'course.off_web', 'course', $courseId);
            }
            if ($clean !== []) {
                DB::table('courses')->where('id', $courseId)->update([...$clean,
                    ...(array_intersect(array_keys($clean), self::PUBLISHED) === [] ? [] : ['draft_changed_at' => DB::raw('clock_timestamp()')])]);
                array_intersect(array_keys($clean), self::PUBLISHED) === [] || event(new DraftChanged($courseId));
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

    public function onWeb(): array
    {
        // La lee también quien llega sin cuenta
        return $this->context->elevate(fn (): array => DB::table('courses')->where('is_public', true)->where('status', 'PUBLISHED')->pluck('is_featured', 'id')->map(fn (mixed $first): bool => (bool) $first)->all());
    }

    public function marks(): array
    {
        return DB::table('courses')->get(['id', 'is_public', 'is_featured'])->mapWithKeys(fn (object $c): array => [(string) $c->id => ['public' => (bool) $c->is_public, 'featured' => (bool) $c->is_featured]])->all();
    }

    public function mark(string $courseId, ?bool $public, ?bool $featured): void
    {
        $marks = array_filter(['is_public' => $public, 'is_featured' => $featured], is_bool(...));
        $marks === [] || $this->save($courseId, $marks);
    }

    /** Los alumnos dejan de verlo. Sus matrículas, notas y avance quedan como están, y lo recuperan igual al mostrarlo. */
    public function hide(string $courseId): void
    {
        DB::transaction(function () use ($courseId): void {
            // Sin foto publicada nadie lo encuentra: ni sus alumnos, ni el catálogo, ni las ventas. Las fotos no se borran
            $hidden = DB::table('courses')->where('id', $courseId)->where('status', 'PUBLISHED')
                ->update(['status' => 'DRAFT', 'published_version_id' => null, 'publish_at' => null, 'publish_by' => null, 'publish_problem' => null]);
            $hidden === 0 || $this->audit->note('course.hidden', 'course', $courseId);
        });
    }

    /** A nombre de quien lo programa. Null: ya no se muestra solo. */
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

    /**
     * Una forma de entrar que la institución no permite no se enciende. Los cursos que ya la usaban siguen igual.
     *
     * @param  array<string, mixed>  $clean
     */
    public function checkWays(?string $courseId, array $clean): void
    {
        $ways = self::ways();
        $now = $courseId === null ? null : DB::table('courses')->where('id', $courseId)->first(['self_enroll', 'enroll_key']);
        if (($clean['self_enroll'] ?? false) && ! in_array('SELF', $ways, true) && ! ($now->self_enroll ?? false)) {
            throw ValidationException::withMessages(['self_enroll' => 'Tu institución no permite que los alumnos se matriculen solos.']);
        }
        if (($clean['enroll_key'] ?? null) !== null && ! in_array('KEY', $ways, true) && ($now->enroll_key ?? null) === null) {
            throw ValidationException::withMessages(['enroll_key' => 'Tu institución no permite entrar con una clave.']);
        }
    }

    /** @return list<string> SELF y KEY: las formas de entrar que permite la institución, además de matricular a mano y de vender */
    public static function ways(): array
    {
        $ways = trim((string) (DB::table('tenant_settings')->value('enroll_ways') ?? '{SELF,KEY}'), '{}');

        return $ways === '' ? [] : explode(',', $ways);
    }

    /** @return array{ways: list<string>, self_first: bool, using: list<array{id: string, title: string, way: string}>} using: los cursos que siguen con una forma que ya no se permite */
    public function waysSetup(): array
    {
        $ways = self::ways();
        $using = [];
        foreach (DB::table('courses')->where('status', '<>', 'ARCHIVED')->where(fn (Builder $q) => $q->where('self_enroll', true)->orWhereNotNull('enroll_key'))->orderBy('title')->get(['id', 'title', 'self_enroll', 'enroll_key']) as $c) {
            foreach (['SELF' => (bool) $c->self_enroll, 'KEY' => $c->enroll_key !== null] as $way => $on) {
                $on && ! in_array($way, $ways, true) && $using[] = ['id' => (string) $c->id, 'title' => (string) $c->title, 'way' => $way];
            }
        }

        return ['ways' => $ways, 'self_first' => (bool) DB::table('tenant_settings')->value('enroll_self_first'), 'using' => $using];
    }

    /** @param list<string> $ways */
    public function allowWays(array $ways, bool $selfFirst): void
    {
        DB::table('tenant_settings')->update(['enroll_ways' => '{'.implode(',', array_intersect(['SELF', 'KEY'], $ways)).'}', 'enroll_self_first' => $selfFirst && in_array('SELF', $ways, true)]);
    }

    public function checkShortName(?string $courseId, ?string $name): void
    {
        if ($name !== null && DB::table('courses')->when($courseId !== null, fn (Builder $q) => $q->where('id', '<>', $courseId))->whereRaw('lower(short_name) = lower(?)', [$name])->exists()) {
            throw ValidationException::withMessages(['short_name' => 'Otro curso ya usa ese código. Elige otro.']);
        }
    }

    /** @return array{taken: bool, free: string|null} free: el mismo con un número detrás, si ya está tomado */
    public function code(string $code, ?string $except): array
    {
        /** @var list<string> $used */
        $used = DB::table('courses')->when($except !== null, fn (Builder $q) => $q->where('id', '<>', $except))->whereNotNull('short_name')
            ->whereRaw('starts_with(lower(short_name), lower(?))', [mb_substr($code, 0, 26)])->pluck('short_name')->map(fn (string $used): string => mb_strtolower($used))->all();
        if (! in_array(mb_strtolower($code), $used, true)) {
            return ['taken' => false, 'free' => null];
        }
        $n = 2;
        while (in_array(mb_strtolower($free = mb_substr($code, 0, 26)."-$n"), $used, true)) {
            $n++;
        }

        return ['taken' => true, 'free' => $free];
    }

    /** Agrega los que faltan, o quita del final los que están vacíos. */
    private function modules(string $courseId, int $wanted): void
    {
        /** @var list<string> $ids */
        $ids = DB::table('course_sections')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->pluck('id')->all();
        for ($n = count($ids) + 1; $n <= $wanted; $n++) {
            $this->draft->addSection($courseId, "Módulo $n");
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
        event(new DraftChanged($courseId));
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
        event(new DraftChanged($courseId));
    }

    /** @return list<array{name: string, drawing: string|null, parent: string|null}> las categorías de la institución, en su orden */
    public function categories(): array
    {
        return $this->categories->shown();
    }
}
