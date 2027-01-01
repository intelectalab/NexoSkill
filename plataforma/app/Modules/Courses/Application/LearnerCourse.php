<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Agenda\Application\Contracts\WeeklySchedule;
use App\Modules\Certificates\Application\Contracts\IssuedCertificates;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Application\Contracts\FinishedModules;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Modules\Courses\Domain\Completion;
use App\Modules\Courses\Domain\CourseDates;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Courses\Domain\Stars;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\MockExams\Application\Contracts\CourseMocks;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * El curso como lo ve el alumno: la versión publicada, sin lo oculto, con lo que aún no se abre
 * cerrado y sin su contenido. Las condiciones se comprueban aquí, al entregar, no solo al listar.
 *
 * @phpstan-import-type Wait from PaidModules
 * @phpstan-import-type Gate from PaidModules
 */
final readonly class LearnerCourse implements CourseItems, FinishedModules
{
    private const string WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    private const array COLUMNS = ['c.id', 'c.starts_on', 'c.ends_on', 'c.access_days', 'c.after_end', 'c.after_days', 'c.mode', 'c.category',
        'e.id as enrollment_id', 'e.student_id', 'e.status', 'e.free_sections', 'e.enrolled_at', 'e.restarted_at', 'v.snapshot'];

    public function __construct(private CourseProgress $progress, private FileCatalog $files, private ActivityRunner $runner, private Levels $levels, private Scenes $scenes, private SeatHolds $holds, private QuizResults $quizzes, private TenantContext $context, private StudentDirectory $people, private IssuedCertificates $certificates, private Clock $clock, private PracticeBank $practice, private CourseMocks $mocks, private PaidModules $modules, private SectionPasses $passes, private LiveClasses $live, private WeeklySchedule $week, private Classmates $mates, private Conditions $conditions) {}

    /** @return array<int, array<string, mixed>> */
    public function list(string $studentId): array
    {
        $rows = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')
            ->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->whereIn('e.status', ['ACTIVE', 'TRIAL'])->orderBy('c.title')
            ->get(self::COLUMNS);

        $holds = $rows->isEmpty() ? [] : $this->holds->of($studentId);
        $teachers = $this->teachers(array_values($rows->pluck('id')->all()));
        $paid = $rows->isEmpty() ? [] : $this->modules->of($studentId);
        $courses = $rows->map(function (stdClass $row) use ($studentId, $holds, $teachers, $paid): array {
            $done = $this->completed($row->enrollment_id);
            $snapshot = $this->opened($row, $paid[$row->id] ?? null, $done);
            $dates = $this->clock->dates($row);
            $shut = $dates->lock();

            return [...self::world($snapshot, $this->stars($studentId, $snapshot, $done)), 'id' => $row->id, 'title' => $snapshot['course']['title'], 'summary' => $snapshot['course']['summary'], 'level' => self::level($snapshot), 'cover' => $snapshot['course']['cover'] ?? null, 'progress' => self::progress($snapshot, $done), 'activities' => self::tally($snapshot, $done),
                'category' => $row->category, 'mode' => $row->mode, 'teachers' => $teachers[$row->id] ?? [], ...$dates->toArray(), 'shut' => $shut,
                'next' => $shut === null ? self::next($snapshot, $done, $holds[$row->id] ?? null) : null, 'on_hold' => isset($holds[$row->id]), 'hold_month' => ($holds[$row->id] ?? null) === SeatHolds::MONTH, 'on_trial' => $row->status === 'TRIAL'];
        })->values()->all();

        /** @var array<int, array<string, mixed>> */
        return $this->scenes->linked($courses);
    }

    /**
     * Cómo va en esos cursos. Lo que terminó sigue terminado aunque ya no esté en el curso; probarlo no es terminarlo.
     *
     * @param  list<string>  $courseIds
     * @return array<string, array{state: 'DONE'|'IN'|'TRIAL', progress: int}>
     */
    public function standing(string $studentId, array $courseIds): array
    {
        $standing = [];
        $rows = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->whereIn('c.id', $courseIds)->get(['c.id', 'e.id as enrollment_id', 'e.student_id', 'e.status', 'e.free_sections', 'v.snapshot']);
        foreach ($rows as $row) {
            $progress = self::progress($this->seen($row), $this->completed($row->enrollment_id));
            $state = match (true) {
                $row->status === 'TRIAL' => 'TRIAL',
                $progress === 100 => 'DONE',
                $row->status === 'ACTIVE' => 'IN',
                default => null,
            };
            if ($state !== null) {
                $standing[(string) $row->id] = ['state' => $state, 'progress' => $progress];
            }
        }

        return $standing;
    }

    /**
     * Lo publicado, sin lo que un niño no debe ver. Al publicar ya no se acepta; esto cubre lo publicado antes de que el curso fuera de kinder.
     *
     * @return array<string, mixed>
     */
    private function forStudent(string $json): array
    {
        $snapshot = self::decode($json);
        if ($this->levels->isKinder(self::level($snapshot))) {
            foreach ($snapshot['sections'] as $i => $section) {
                $snapshot['sections'][$i]['items'] = array_values(array_filter($section['items'], function (array $item): bool {
                    $type = ItemType::from($item['type']);

                    // Un muro que muestra todo sin que nadie lo revise se publicó antes de que el curso fuera de kinder
                    return $type->isForChildren() && ($type !== ItemType::Wall || ($item['content']['review'] ?? false) === true);
                }));
            }
        }

        return $snapshot;
    }

    /**
     * Lo que ve según su matrícula. A quien solo lo prueba se le cierra lo que viene después de las secciones gratis.
     *
     * @return array<string, mixed>
     */
    private function seen(stdClass $enrollment): array
    {
        $snapshot = $this->withOwnClosings(Audience::cut($this->forStudent($enrollment->snapshot), $enrollment->student_id), $enrollment->student_id);

        return $enrollment->status === 'TRIAL' ? self::sample($snapshot, (int) $enrollment->free_sections) : $snapshot;
    }

    /**
     * Quien tiene otra fecha para un examen lo ve abierto hasta la suya.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>
     */
    private function withOwnClosings(array $snapshot, string $studentId): array
    {
        $exams = array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => $i['type'] === ItemType::Quiz->value && $i['closes_at'] !== null);
        $own = $this->quizzes->closings(array_column($exams, 'id'), $studentId);
        foreach ($own === [] ? [] : $snapshot['sections'] as $i => $section) {
            foreach ($section['items'] as $n => $item) {
                $at = $own[$item['id']][$studentId] ?? null;
                if ($at !== null && Carbon::parse($at)->gt(Carbon::parse($item['closes_at']))) {
                    $snapshot['sections'][$i]['items'][$n]['closes_at'] = Carbon::parse($at)->toIso8601String();
                }
            }
        }

        return $snapshot;
    }

    /**
     * Las tareas, los cuestionarios y lo que se hace con el grupo no se prueban: los lleva un docente.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>
     */
    private static function sample(array $snapshot, int $freeSections): array
    {
        $left = self::free($snapshot, $freeSections);
        foreach ($snapshot['sections'] as $i => $section) {
            foreach ($section['items'] as $n => $item) {
                $snapshot['sections'][$i]['items'][$n]['for_sale'] = $left === 0 || self::needsTeacher($item);
            }
            $left -= $left > 0 && self::hasContent($section) ? 1 : 0;
        }

        return $snapshot;
    }

    /** @param array<string, mixed> $item */
    private static function needsTeacher(array $item): bool
    {
        $type = ItemType::from($item['type']);

        return ($type->isActivity() && $type !== ItemType::Video) || $type === ItemType::Practice;
    }

    /**
     * El curso con cada módulo abierto o cerrado para esa persona: la única respuesta, al listar y al entregar.
     *
     * @param  Gate|null  $gate
     * @param  array<string, true>|null  $done  null: todavía no se consultó
     * @return array<string, mixed>
     */
    private function opened(stdClass $row, ?array $gate, ?array $done = null): array
    {
        $snapshot = $this->seen($row);
        $byPassing = SectionPasses::matter($snapshot);
        if ($gate === null && ! $byPassing && ! Conditions::matter($snapshot)) {
            return $snapshot;
        }
        $done ??= $this->completed($row->enrollment_id);
        $snapshot = $this->conditions->settle($snapshot, $row->student_id, $row->id, $done);
        $onTrial = $row->status === 'TRIAL';

        return self::gated($snapshot, $gate, $done, $byPassing ? $this->passes->of($row->student_id, $row->id, $snapshot, $done, $onTrial) : [], $onTrial);
    }

    /**
     * Cierra los módulos que todavía no se pagaron y los que esperan que termine o apruebe el anterior.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  Gate|null  $gate  null: no se paga por módulos
     * @param  array<string, true>  $done
     * @param  array<string, bool>  $passed
     * @return array<string, mixed>
     */
    private static function gated(array $snapshot, ?array $gate, array $done, array $passed, bool $onTrial): array
    {
        $before = null;
        foreach ($snapshot['sections'] as $i => $section) {
            if (! self::isShown($section)) {
                continue;
            }
            $wait = $gate['waits'][$section['id']] ?? null;
            $how = $before === null ? null : ($section['opens_with'] ?? null);
            $ready = $before === null || ($passed[$before['id']] ?? false);
            $asks = $before === null ? [] : ['item' => $before['title'], 'percent' => SectionPasses::minimum($before)];
            $isSold = $gate !== null && ! $gate['rest'] && ! in_array($section['id'], $gate['open'], true);
            if ($how === 'EARNED' && $ready && $onTrial) {
                foreach ($section['items'] as $n => $item) {
                    $snapshot['sections'][$i]['items'][$n]['for_sale'] = self::needsTeacher($item);
                }
            } elseif ($how === 'EARNED' && ! $ready && ($isSold || $onTrial)) {
                // Pagar no es la única forma de abrirlo
                $snapshot['sections'][$i]['earn'] = $asks;
            }
            $lock = match (true) {
                // Pagado o no, primero se dice qué pago falta
                $isSold && ! ($how === 'EARNED' && $ready) => ['reason' => 'MODULE', 'at' => $wait['on'] ?? null, ...self::asked($wait, $section, ($gate['in_order'] && $before !== null && ! self::isDone($before, $done)) || ($how === 'PREVIOUS' && ! $ready) ? $before : null)],
                $gate !== null && $gate['in_order'] && $before !== null && ! self::isDone($before, $done) => ['reason' => 'PREVIOUS', 'item' => $before['title']],
                $how === 'PREVIOUS' && ! $ready => ['reason' => 'PREVIOUS', ...$asks],
                default => null,
            };
            // Se agregó después de su compra y ningún pago suyo lo abre todavía: no detiene a lo que sí compró
            $isExtra = $wait === null && ($lock['reason'] ?? null) === 'MODULE';
            $before = $isExtra ? $before : $section;
            $snapshot['sections'][$i]['passed'] = $passed[$section['id']] ?? null;
            if ($lock !== null) {
                $snapshot['sections'][$i]['module'] = $lock;
                foreach (array_keys($section['items']) as $n) {
                    $snapshot['sections'][$i]['items'][$n]['module'] = $lock;
                    $snapshot['sections'][$i]['items'][$n]['extra'] = $isExtra && ! isset($done[$section['items'][$n]['id']]);
                }
            }
        }

        return $snapshot;
    }

    /**
     * De quién es el pago que falta, cuánto es y qué más se pide además de pagarlo.
     *
     * @param  Wait|null  $wait  null: ningún pago suyo lo abre
     * @param  array<string, mixed>  $section
     * @param  array<string, mixed>|null  $first  el módulo que además tiene que terminar antes
     * @return array{company: bool, part: int|null, paid: bool, amount: string|null, order: string|null, online: bool, review: bool, needs: array{item: string|null, on: string|null, any: bool}|null, also: array{any: bool, missing: list<array<string, mixed>>}|null}
     */
    private static function asked(?array $wait, array $section, ?array $first): array
    {
        $needs = $wait['needs'] ?? null;
        $unmet = ($section['conditions'] ?? null) === null ? null : (array_values(array_filter(array_column($section['items'], 'unmet')))[0] ?? null);

        return [
            'company' => $wait['company'] ?? false, 'part' => $wait['part'] ?? null, 'paid' => $wait['paid'] ?? false, 'amount' => $wait['amount'] ?? null, 'order' => $wait['order'] ?? null, 'online' => $wait['online'] ?? false, 'review' => $wait['review'] ?? false,
            'needs' => $first === null ? $needs : ['item' => (string) $first['title'], 'on' => $needs !== null && ! $needs['any'] ? $needs['on'] : null, 'any' => false],
            'also' => $unmet === null ? null : ['any' => $unmet['any'], 'missing' => $unmet['missing']],
        ];
    }

    public function finished(string $studentId, string $courseId): array
    {
        $row = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->where('e.course_id', $courseId)->whereIn('e.status', ['ACTIVE', 'TRIAL'])->first(self::COLUMNS);
        if ($row === null) {
            return [];
        }
        $snapshot = $this->seen($row);
        $done = $this->completed($row->enrollment_id);
        $passed = SectionPasses::matter($snapshot) ? $this->passes->of($studentId, $courseId, $snapshot, $done, false) : [];

        $ready = array_values(array_map(fn (array $s): array => ['id' => (string) $s['id'], 'title' => (string) $s['title'], 'done' => $passed[$s['id']] ?? self::isDone($s, $done)], array_filter($snapshot['sections'], self::isShown(...))));
        // Los que todavía se están llenando: nadie pudo terminarlos
        $live = array_column(self::modules(self::decode($row->snapshot)), 'id');
        $empty = DB::table('course_sections')->where('course_id', $courseId)->where('is_hidden', false)->whereNotIn('id', $live)->orderBy('position')->pluck('title', 'id')->all();

        return [...$ready, ...array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title, 'done' => false], array_keys($empty), array_values($empty))];
    }

    public function finishRule(string $courseId): string
    {
        return DB::table('course_sections')->where('course_id', $courseId)->whereNotNull('opens_with')->exists() ? 'PASS' : 'DONE';
    }

    /**
     * Terminó todo lo obligatorio del módulo.
     *
     * @param  array<string, mixed>  $section
     * @param  array<string, true>  $done
     */
    private static function isDone(array $section, array $done): bool
    {
        return array_diff(self::required(['sections' => [$section]]), array_keys($done)) === [];
    }

    /** @param array<string, mixed> $section */
    private static function isShown(array $section): bool
    {
        return array_filter($section['items'], fn (array $i): bool => ! $i['hidden']) !== [];
    }

    /**
     * Los módulos publicados que se ven, en su orden.
     *
     * @param  array<string, mixed>  $snapshot
     * @return list<array{id: string, title: string, content: bool}>
     */
    public static function modules(array $snapshot): array
    {
        return array_values(array_map(fn (array $s): array => ['id' => (string) $s['id'], 'title' => (string) $s['title'], 'content' => true], array_filter($snapshot['sections'], self::isShown(...))));
    }

    /**
     * Cuántas secciones se abren gratis: nunca todas, aunque el curso se haya vuelto a publicar con menos.
     *
     * @param  array<string, mixed>  $snapshot
     */
    public static function free(array $snapshot, int $wanted): int
    {
        return max(0, min($wanted, count(array_filter($snapshot['sections'], self::hasContent(...))) - 1));
    }

    /** @param array<string, mixed> $section */
    private static function hasContent(array $section): bool
    {
        return array_filter($section['items'], fn (array $i): bool => ! $i['hidden'] && ItemType::from($i['type'])->counts()) !== [];
    }

    /**
     * Cómo se dibuja el curso: su dibujo y su color, si se eligieron. Las estrellas, solo en kinder.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, array{got: int, of: int}>|null  $stars
     * @return array<string, mixed>
     */
    private static function world(array $snapshot, ?array $stars): array
    {
        return [
            'drawing' => $snapshot['course']['drawing'] ?? null, 'world' => $snapshot['course']['world'] ?? null,
            ...($stars === null ? [] : ['stars' => ['got' => array_sum(array_column($stars, 'got')), 'of' => array_sum(array_column($stars, 'of'))]]),
        ];
    }

    /**
     * Las estrellas de cada elemento de un curso de kinder. En los demás niveles no hay: null.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     * @return array<string, array{got: int, of: int}>|null
     */
    private function stars(string $studentId, array $snapshot, array $done): ?array
    {
        if (! $this->levels->isKinder(self::level($snapshot))) {
            return null;
        }
        $items = array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => ! $i['hidden'] && ItemType::from($i['type'])->counts());
        $games = array_column(array_filter($items, fn (array $i): bool => $i['type'] === ItemType::Activity->value), 'id');
        $best = $this->runner->best($studentId, $games);
        $stars = [];
        foreach ($items as $item) {
            $game = in_array($item['id'], $games, true);
            $stars[$item['id']] = ['of' => $game ? Stars::GAME : Stars::REST, 'got' => match (true) {
                ! isset($done[$item['id']]) => 0,
                $game => Stars::ofGame($best[$item['id']] ?? null),
                default => Stars::REST,
            }];
        }

        return $stars;
    }

    /**
     * Null es el de la institución, y así viene también en lo publicado antes de que hubiera niveles.
     *
     * @param  array<string, mixed>  $snapshot
     */
    private static function level(array $snapshot): ?string
    {
        return $snapshot['course']['level'] ?? null;
    }

    /** @return array<string, mixed> */
    public function show(string $studentId, string $courseId): array
    {
        [$enrollmentId, $snapshot, $onTrial, $dates, $byModules] = $this->enrolled($studentId, $courseId);
        $shut = $dates->lock();
        $done = $this->completed($enrollmentId);
        $titles = self::titles($snapshot);
        $stars = $this->stars($studentId, $snapshot, $done);
        $hold = $this->holds->of($studentId)[$courseId] ?? null;

        return [
            ...self::world($snapshot, $stars),
            ...$this->front($courseId, $snapshot),
            'id' => $courseId,
            'title' => $snapshot['course']['title'],
            'summary' => $snapshot['course']['summary'],
            'level' => self::level($snapshot),
            'progress' => self::progress($snapshot, $done),
            // Que la institución tenga certificados no quiere decir que ESTE curso dé uno
            'gives_certificate' => DB::table('certificate_settings')->where('course_id', $courseId)->where('is_enabled', true)->where('audience', '<>', 'STAFF')->exists(),
            ...$this->extras($studentId, $courseId, $onTrial || $shut !== null, $snapshot),
            'on_hold' => $hold !== null,
            'hold_month' => $hold === SeatHolds::MONTH,
            'on_trial' => $onTrial,
            'by_modules' => $byModules,
            ...$dates->toArray(),
            'shut' => $shut,
            'sections' => array_values(array_filter(array_map(fn (array $section): array => [
                'id' => $section['id'],
                'title' => $section['title'],
                // En qué quedó cada módulo que se abre con un pago
                'module' => ! $byModules && ! SectionPasses::matter($snapshot) ? null : ($section['module'] ?? ['reason' => ($section['passed'] ?? self::isDone($section, $done)) ? 'DONE' : 'OPEN']),
                'earn' => $section['earn'] ?? null,
                'items' => array_values(array_map(function (array $item) use ($studentId, $courseId, $snapshot, $done, $titles, $stars, $hold, $shut): array {
                    $lock = $shut ?? self::lock($snapshot, $item, $done, $titles, $hold);

                    return [
                        'id' => $item['id'], 'type' => $item['type'], 'title' => $item['title'], 'required' => $item['required'],
                        'completion' => $item['completion'], 'done' => isset($done[$item['id']]) || ($item['type'] === ItemType::Certificate->value && $this->certificates->has($studentId, $courseId, $item['content']['certificate_id'] ?? null)), 'lock' => $lock,
                        'stars' => $stars[$item['id']] ?? null,
                        'new' => self::isNew($item) && ! isset($done[$item['id']]),
                        // El texto a la vista va dentro de la sección; lo demás se abre aparte
                        'text' => $lock === null && $item['type'] === ItemType::Text->value ? $item['content']['text'] : null,
                    ];
                }, array_filter($section['items'], fn (array $item): bool => ! $item['hidden']))),
            ], $snapshot['sections']), fn (array $section): bool => $section['items'] !== [])),
        ];
    }

    /**
     * Qué más tiene el curso aparte de su contenido. Una pestaña sin nada no se muestra.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array{mode: string, practice: bool, mocks: bool, classes: bool, timetable: bool, people: bool}
     */
    private function extras(string $studentId, string $courseId, bool $closed, array $snapshot): array
    {
        $course = DB::table('courses')->where('id', $courseId)->sole(['mode', 'has_practice', 'has_mocks']);
        // Un niño no lee listas: ni clases ni compañeros
        $together = ! $closed && ! $this->levels->isKinder(self::level($snapshot));
        $own = fn (array $t): bool => $t['course_id'] === $courseId || in_array($courseId, $t['brought_by'], true);

        return [
            'mode' => $course->mode,
            'practice' => ! $closed && $course->has_practice && array_filter($this->practice->topics([$courseId]), $own) !== [],
            'mocks' => ! $closed && $course->has_mocks && $this->mocks->has($studentId, $courseId),
            'classes' => $together && self::lives($snapshot) !== [],
            'timetable' => $together && $this->weekly($studentId, $courseId) !== [],
            'people' => $together && $this->mates->has($courseId, $course->mode),
        ];
    }

    /**
     * Sus clases en vivo y su horario de la semana.
     *
     * @return array{live: list<array<string, mixed>>, week: list<array<string, mixed>>}
     */
    public function classes(string $studentId, string $courseId): array
    {
        [$enrollmentId, $snapshot, $onTrial, $dates] = $this->enrolled($studentId, $courseId);
        abort_if($onTrial || $dates->lock() !== null, 404);
        $items = self::lives($snapshot);
        $done = $this->completed($enrollmentId);
        $titles = self::titles($snapshot);
        $hold = $this->holds->of($studentId)[$courseId] ?? null;
        $live = [];
        foreach ($this->live->of([$courseId]) as $class) {
            $item = $items[$class['item_id']] ?? null;
            if ($item !== null) {
                $live[] = ['id' => $item['id'], 'title' => $item['title'], 'starts_at' => $class['starts_at'], 'minutes' => $class['minutes'], 'cancelled' => $class['cancelled'], 'recording' => $class['recorded'],
                    'locked' => self::lock($snapshot, $item, $done, $titles, $hold) !== null];
            }
        }

        return ['live' => $live, 'week' => $this->weekly($studentId, $courseId)];
    }

    /** @return array{teachers: list<string>, students: list<array{name: string, me: bool}>} */
    public function classmates(string $studentId, string $courseId): array
    {
        abort_unless($this->show($studentId, $courseId)['people'], 404);

        return $this->mates->of($courseId, $studentId);
    }

    /**
     * Sus docentes y compañeros, para el buscador. Los mismos que ya ve dentro de cada curso.
     *
     * @return list<array{name: string, teacher: bool, course: string, course_id: string}>
     */
    public function findPeople(string $studentId, string $words): array
    {
        $plain = fn (string $text): string => mb_strtolower(Str::ascii($text));
        $found = [];
        foreach ($this->list($studentId) as $course) {
            if ($course['shut'] !== null || $this->levels->isKinder($course['level']) || ! $this->mates->has($course['id'], $course['mode'])) {
                continue;
            }
            $people = $this->mates->of($course['id'], $studentId);
            foreach ([...array_map(fn (string $n): array => ['name' => $n, 'me' => false, 'teacher' => true], $people['teachers']), ...array_map(fn (array $p): array => [...$p, 'teacher' => false], $people['students'])] as $person) {
                if (! $person['me'] && str_contains($plain($person['name']), $plain($words))) {
                    $found[] = ['name' => $person['name'], 'teacher' => $person['teacher'], 'course' => (string) $course['title'], 'course_id' => (string) $course['id']];
                }
            }
        }

        return array_slice($found, 0, 8);
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @return array<string, array<string, mixed>> las clases en vivo que ve
     */
    private static function lives(array $snapshot): array
    {
        return array_column(array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => $i['type'] === ItemType::Live->value && ! $i['hidden']), null, 'id');
    }

    /** @return list<array<string, mixed>> */
    private function weekly(string $studentId, string $courseId): array
    {
        return array_values(array_filter($this->week->ofStudent($studentId), fn (array $b): bool => $b['course_id'] === $courseId));
    }

    /**
     * Lo de la cabecera: su portada y quién lo dicta.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array{cover: mixed, teachers: list<string>}
     */
    private function front(string $courseId, array $snapshot): array
    {
        return [
            'cover' => $this->scenes->linked(['cover' => $snapshot['course']['cover'] ?? []])['cover'] ?: null,
            'teachers' => $this->teachers([$courseId])[$courseId] ?? [],
        ];
    }

    /**
     * @param  list<string>  $courseIds
     * @return array<string, list<string>> los nombres de quienes dictan cada curso
     */
    private function teachers(array $courseIds): array
    {
        return $courseIds === [] ? [] : $this->context->elevate(function () use ($courseIds): array {
            $rows = DB::table('course_teachers')->whereIn('course_id', $courseIds)->get(['course_id', 'user_id']);
            $people = $this->people->describe(array_values($rows->pluck('user_id')->unique()->all()));
            $names = [];
            foreach ($rows as $row) {
                $p = $people[$row->user_id] ?? null;
                $p === null || $names[(string) $row->course_id][] = trim("{$p['first_name']} {$p['last_name']}");
            }

            return $names;
        });
    }

    /**
     * Los primeros tres días, o hasta que lo termine.
     *
     * @param  array<string, mixed>  $item
     */
    private static function isNew(array $item): bool
    {
        return is_string($item['since'] ?? null) && Carbon::parse($item['since'])->gt(Carbon::now()->subDays(3));
    }

    /** Terminó una práctica: se completa donde un curso suyo la pide y ya está abierta. */
    public function practiced(string $studentId, string $topicId, int $level): void
    {
        $rows = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->where('e.status', 'ACTIVE')->get(self::COLUMNS);
        foreach ($rows as $row) {
            if ($this->clock->dates($row)->lock() !== null) {
                continue;
            }
            $snapshot = $this->opened($row, $this->modules->of($studentId)[$row->id] ?? null, $this->completed($row->enrollment_id));
            foreach (array_merge([], ...array_column($snapshot['sections'], 'items')) as $item) {
                $asked = $item['type'] === ItemType::Practice->value && ! $item['hidden'] ? $item['content']['practice'] : null;
                if ($asked !== null && $asked['topic_id'] === $topicId && $asked['level'] === $level
                    && self::lock($snapshot, $item, $this->completed($row->enrollment_id), self::titles($snapshot), $this->holds->of($studentId)[$row->id] ?? null) === null) {
                    $this->progress->complete($studentId, $row->id, $item['id']);
                }
            }
        }
    }

    /**
     * Entrega un elemento abierto. Si se completa al abrirlo, queda completo.
     *
     * @return array<string, mixed>
     */
    public function item(string $studentId, string $courseId, string $itemId): array
    {
        [$enrollmentId, $snapshot, $item] = $this->available($studentId, $courseId, $itemId);

        if ($item['completion'] === Completion::View->value && ItemType::from($item['type'])->counts()) {
            $this->progress->complete($studentId, $courseId, $itemId);
        }

        $content = $item['content'];
        if ($item['type'] === ItemType::Activity->value) {
            $content = ['activity' => [...self::withStars($this->runner->open($studentId, $courseId, $itemId, $content['question_ids'])), 'needed' => $this->progress->needed($courseId, $itemId),
                'layout' => $content['layout'] ?? 'AUTO', 'style' => $content['style'] ?? 'PLAIN']];
        }
        if (ItemType::from($item['type'])->isActivity()) {
            // Tienen su propia pantalla, que entrega solo lo que toca en cada momento. Al niño se le lee la consigna aquí mismo
            $content = $this->levels->isKinder(self::level($snapshot)) ? ['text' => $content['text'] ?? ''] : [];
        }
        $seen = fn (array $file): bool => $file['mime'] === 'application/pdf' || str_starts_with($file['mime'], 'image/');
        $link = fn (array $file): array => [...$file,
            // De un Word aquí solo se ve su texto: siempre se puede descargar
            ...($file['mime'] === self::WORD ? ['read' => $this->files->textLink($file['id'], $studentId)] : []),
            // Uno que no se descarga solo se quita del todo si hay cómo verlo en la página
            'url' => ($content['download'] ?? true) || ! $seen($file) ? $this->files->temporaryLink($file['id'], $studentId) : null,
            ...($seen($file) ? ['view' => $this->files->viewLink($file['id'], $studentId)] : [])];
        if (isset($content['file'])) {
            $content['file'] = $link($content['file']);
        }
        if (isset($content['slides'])) {
            $content['slides'] = $this->scenes->linked($content['slides']);
        }
        if (isset($content['files'])) {
            $content['files'] = array_map($link, $content['files']);
        }

        return ['id' => $item['id'], 'level' => self::level($snapshot), 'type' => $item['type'], 'title' => $item['title'], 'completion' => $item['completion'], 'comments' => $item['comments'] ?? false,
            'done' => isset($this->completed($enrollmentId)[$itemId]), 'content' => $content];
    }

    /** @param array<array-key, mixed>|null $only algunos de sus archivos; null: todos */
    public function zip(string $studentId, string $courseId, string $itemId, ?array $only): Response
    {
        [, , $item] = $this->available($studentId, $courseId, $itemId);
        // Donde se quitó la descarga el zip sería la puerta de atrás
        abort_unless(isset($item['content']['files']) && ($item['content']['download'] ?? true), 404);
        $files = array_column($item['content']['files'], 'name', 'id');
        $files = $only === null ? $files : array_intersect_key($files, array_flip(array_filter($only, is_string(...))));
        abort_if($files === [], 404);

        return $this->files->zip($files, $item['title']);
    }

    /** @return array<string, mixed> un intento nuevo de la actividad */
    public function again(string $studentId, string $courseId, string $itemId): array
    {
        [, , $item] = $this->solvable($studentId, $courseId, $itemId);

        return [...$this->runner->again($studentId, $courseId, $itemId, $item['content']['question_ids']), 'needed' => $this->progress->needed($courseId, $itemId),
            'layout' => $item['content']['layout'] ?? 'AUTO', 'style' => $item['content']['style'] ?? 'PLAIN'];
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @return array<string, mixed>
     */
    public function answer(string $studentId, string $courseId, string $itemId, string $questionItemId, string $key, array $response): array
    {
        $this->solvable($studentId, $courseId, $itemId);
        $outcome = $this->runner->answer($studentId, $itemId, $questionItemId, $key, $response);

        if ($outcome['finished']) {
            $this->progress->complete($studentId, $courseId, $itemId);
        }

        return self::withStars($outcome);
    }

    /**
     * Una jugada en un juego.
     *
     * @param  array<array-key, mixed>  $move
     * @return array<string, mixed>
     */
    public function move(string $studentId, string $courseId, string $itemId, string $questionItemId, int $turn, array $move): array
    {
        $this->solvable($studentId, $courseId, $itemId);
        $outcome = $this->runner->move($studentId, $itemId, $questionItemId, $turn, $move);

        if ($outcome['finished']) {
            $this->progress->complete($studentId, $courseId, $itemId);
        }

        return self::withStars($outcome);
    }

    /** @return array{right: bool, feedback: string, hint: string}|null cómo quedó una pieza de una lámina, si ahí se dice */
    public function piece(string $studentId, string $courseId, string $itemId, string $questionItemId, string $piece, string $target): ?array
    {
        $this->solvable($studentId, $courseId, $itemId);

        return $this->runner->piece($studentId, $itemId, $questionItemId, $piece, $target);
    }

    /**
     * Las estrellas que ganó con este intento, si ya lo terminó.
     *
     * @param  array<string, mixed>  $attempt
     * @return array<string, mixed>
     */
    private static function withStars(array $attempt): array
    {
        return [...$attempt, 'stars' => $attempt['finished'] ? Stars::ofGame($attempt['percent']) : null];
    }

    /** Guarda la grabación con la que el alumno va a responder. */
    public function record(string $studentId, string $courseId, string $itemId, string $questionItemId, UploadedFile $recording): string
    {
        $this->solvable($studentId, $courseId, $itemId);

        return $this->runner->record($studentId, $itemId, $questionItemId, $recording);
    }

    /** Para lo que se completa cuando el alumno lo marca. */
    public function markDone(string $studentId, string $courseId, string $itemId): void
    {
        [, , $item] = $this->available($studentId, $courseId, $itemId);

        $type = ItemType::from($item['type']);
        if (! $type->counts() || $type->completion() !== null) {
            throw ValidationException::withMessages(['item' => 'Este elemento no se marca.']);
        }

        $this->progress->complete($studentId, $courseId, $itemId);
    }

    public function open(string $studentId, string $courseId, string $itemId, string $type): array
    {
        [$enrollmentId, , $item, $over] = $this->available($studentId, $courseId, $itemId, evenIfClosed: true);
        abort_if($item['type'] !== $type, 404);

        return ['enrollment_id' => $enrollmentId, 'title' => $item['title'], 'closes_at' => $item['closes_at'], 'content' => $item['content'],
            'closed' => $over || $item['closes_at'] !== null && Carbon::now()->gte(Carbon::parse($item['closes_at']))];
    }

    public function lockOf(string $studentId, string $courseId, string $itemId): ?string
    {
        try {
            [$enrollmentId, $snapshot, , $dates] = $this->enrolled($studentId, $courseId);
        } catch (NotFoundHttpException) {
            return 'GONE';
        }
        $item = array_values(array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => $i['id'] === $itemId && ! $i['hidden']))[0] ?? null;
        if ($item === null) {
            return 'GONE';
        }

        return ($dates->lock() ?? self::lock($snapshot, $item, $this->completed($enrollmentId), self::titles($snapshot), $this->holds->of($studentId)[$courseId] ?? null))['reason'] ?? null;
    }

    public function nextFor(string $studentId, string $courseId): ?array
    {
        [$enrollmentId, $snapshot, , $dates] = $this->enrolled($studentId, $courseId);

        return $dates->lock() === null ? self::next($snapshot, $this->completed($enrollmentId), $this->holds->of($studentId)[$courseId] ?? null) : null;
    }

    /**
     * Una actividad que todavía recibe respuestas. Terminada se puede repasar siempre; responder, solo hasta el cierre.
     *
     * @return array{string, array<string, mixed>, array<string, mixed>, bool}
     */
    private function solvable(string $studentId, string $courseId, string $itemId): array
    {
        $found = $this->available($studentId, $courseId, $itemId);
        [, , $item, $over] = $found;
        abort_if($item['type'] !== ItemType::Activity->value, 404);

        if ($over || ($item['closes_at'] !== null && Carbon::now()->gte(Carbon::parse($item['closes_at'])))) {
            throw new HttpResponseException(new JsonResponse(['code' => 'ITEM_CLOSED', 'message' => 'Esta actividad ya cerró.'], 423));
        }

        return $found;
    }

    /**
     * @return array{string, array<string, mixed>, array<string, mixed>, bool} matrícula, foto, elemento y si el curso ya terminó
     */
    private function available(string $studentId, string $courseId, string $itemId, bool $evenIfClosed = false): array
    {
        [$enrollmentId, $snapshot, , $dates] = $this->enrolled($studentId, $courseId);
        $item = null;
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $candidate) {
                if ($candidate['id'] === $itemId && ! $candidate['hidden']) {
                    $item = $candidate;
                }
            }
        }
        abort_if($item === null, 404);

        $lock = $dates->lock() ?? self::lock($snapshot, $item, $this->completed($enrollmentId), self::titles($snapshot), $this->holds->of($studentId)[$courseId] ?? null);
        if (in_array($lock['reason'] ?? null, ['PAYMENT', 'MODULE', 'PREVIOUS', 'ENDED', 'CONDITIONS'], true) && $item['type'] === ItemType::Quiz->value && $this->quizzes->inProgress($studentId, $itemId)) {
            // Un examen que ya empezó se termina
            $lock = null;
        }
        // Una partida que ya cerró se abre: quien la empezó la termina, y su pantalla dice si se puede entrar
        abort_if($lock !== null && ! (($evenIfClosed || $item['type'] === ItemType::Game->value) && $lock['reason'] === 'CLOSED'), 423, 'Este elemento todavía no se abre.');

        return [$enrollmentId, $snapshot, $item, $dates->isOver()];
    }

    /** @return array{string, array<string, mixed>, bool, CourseDates, bool} matrícula, foto, si solo lo está probando, sus fechas y si lo paga por módulos */
    private function enrolled(string $studentId, string $courseId): array
    {
        $row = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')
            ->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->where('e.course_id', $courseId)->whereIn('e.status', ['ACTIVE', 'TRIAL'])
            ->first(self::COLUMNS);
        abort_if($row === null, 404);

        $gate = $this->modules->of($studentId)[$courseId] ?? null;

        return [$row->enrollment_id, $this->opened($row, $gate), $row->status === 'TRIAL', $this->clock->dates($row), $gate !== null];
    }

    /** @return array<string, true> */
    private function completed(string $enrollmentId): array
    {
        return array_fill_keys(DB::table('enrollment_progress')->where('enrollment_id', $enrollmentId)->pluck('item_id')->all(), true);
    }

    /**
     * Por qué no se abre, o null si se abre.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, mixed>  $item
     * @param  array<string, true>  $done
     * @param  array<string, string>  $titles
     * @return array{reason: string, at?: string|null, item?: string, percent?: int|null, company?: bool, part?: int|null, paid?: bool, amount?: string|null, order?: string|null, online?: bool, review?: bool, needs?: array{item: string|null, on: string|null, any: bool}|null, also?: array{any: bool, missing: list<array<string, mixed>>}|null, any?: bool, missing?: list<array<string, mixed>>}|null
     */
    private static function lock(array $snapshot, array $item, array $done, array $titles, ?string $hold): ?array
    {
        if ($item['for_sale'] ?? false) {
            return ['reason' => 'TRIAL'];
        }
        if (isset($item['module'])) {
            return $item['module'];
        }
        if ($hold === SeatHolds::ALL || $hold === SeatHolds::MONTH || ($hold === SeatHolds::NEW && ! isset($done[$item['id']]))) {
            return ['reason' => 'PAYMENT'];
        }
        $now = Carbon::now();

        if ($item['opens_at'] !== null && $now->lt(Carbon::parse($item['opens_at']))) {
            return ['reason' => 'OPENS', 'at' => Carbon::parse($item['opens_at'])->toIso8601String()];
        }
        if (($item['unmet'] ?? null) !== null) {
            return $item['unmet'];
        }
        // Primero lo que falta: si no, un elemento ya cerrado se podría ver sin haber llegado a él
        $after = $item['after'];
        // En un curso en orden, cada elemento espera al obligatorio anterior
        if ($after === null && $snapshot['course']['sequential']) {
            $after = self::previousRequired($snapshot, $item['id']);
        }
        if ($after !== null && isset($titles[$after]) && ! isset($done[$after])) {
            return ['reason' => 'AFTER', 'item' => $titles[$after]];
        }

        if ($item['closes_at'] !== null && $now->gte(Carbon::parse($item['closes_at'])) && ! isset($done[$item['id']])) {
            return ['reason' => 'CLOSED', 'at' => Carbon::parse($item['closes_at'])->toIso8601String()];
        }

        return null;
    }

    /**
     * Con qué sigue: lo primero obligatorio que ya se abre y no terminó.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     * @return array{id: string, title: string, type: string}|null
     */
    private static function next(array $snapshot, array $done, ?string $hold): ?array
    {
        $titles = self::titles($snapshot);
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['required'] && ! $item['hidden'] && ! isset($done[$item['id']]) && self::lock($snapshot, $item, $done, $titles, $hold) === null) {
                    return ['id' => $item['id'], 'title' => $item['title'], 'type' => $item['type']];
                }
            }
        }

        return null;
    }

    /** @param array<string, mixed> $snapshot */
    private static function previousRequired(array $snapshot, string $itemId): ?string
    {
        $previous = null;
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['id'] === $itemId) {
                    return $previous;
                }
                if ($item['required'] && ! $item['hidden'] && ! ($item['extra'] ?? false)) {
                    $previous = $item['id'];
                }
            }
        }

        return null;
    }

    /**
     * Porcentaje de lo obligatorio que ya terminó. Un curso sin nada obligatorio no tiene avance que medir: 0.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     */
    public static function progress(array $snapshot, array $done): int
    {
        $required = self::required($snapshot);

        return $required === [] ? 0 : intdiv(100 * count(array_intersect_key(array_flip($required), $done)), count($required));
    }

    /**
     * Lo obligatorio, contado: cuánto lleva de cuánto.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     * @return array{done: int, of: int}
     */
    private static function tally(array $snapshot, array $done): array
    {
        $required = self::required($snapshot);

        return ['done' => count(array_intersect_key(array_flip($required), $done)), 'of' => count($required)];
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @return list<string>
     */
    public static function required(array $snapshot): array
    {
        $required = [];
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['required'] && ! $item['hidden']) {
                    $required[] = $item['id'];
                }
            }
        }

        return $required;
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @return array<string, string>
     */
    private static function titles(array $snapshot): array
    {
        $titles = [];
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $item) {
                if (! $item['hidden']) {
                    $titles[$item['id']] = $item['title'];
                }
            }
        }

        return $titles;
    }

    /** @return array<string, mixed> */
    public static function decode(string $snapshot): array
    {
        /** @var array<string, mixed> */
        return json_decode($snapshot, true, flags: JSON_THROW_ON_ERROR);
    }
}
