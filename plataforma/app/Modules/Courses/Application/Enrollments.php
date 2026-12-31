<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Domain\Events\EnrolledByHand;
use App\Modules\Courses\Domain\Events\SeatFreed;
use App\Modules\Courses\Domain\Events\StudentRemoved;
use App\Modules\Courses\Domain\Events\StudentsEnrolled;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Quién está en cada curso: por persona, por lista o por sección. Matricular dos veces no duplica. */
final readonly class Enrollments implements CourseSeats
{
    /** Quien está de verdad en el curso: ni salió ni lo está probando. */
    public const array INSIDE = ['ACTIVE', 'PENDING', 'PAUSED'];

    public function __construct(private TenantContext $context, private StudentDirectory $students, private Scenes $scenes, private Clock $clock) {}

    /**
     * @param  list<string>  $studentIds
     * @param  bool  $withinSeats  respeta los cupos. No al confirmar un pago: quien ya pagó entra
     * @param  string|null  $startsOn  el primer día que entra; null: ya
     * @param  string|null  $endsOn  el último; null: mientras dure el curso
     * @param  HandPay|null  $pay  los matricula la institución, y así pagan; null: entran por otro camino
     * @return int cuántos entraron que no estaban
     */
    public function enroll(string $courseId, array $studentIds, string $how, bool $withinSeats = false, ?string $startsOn = null, ?string $endsOn = null, ?HandPay $pay = null): int
    {
        if ($studentIds === []) {
            return 0;
        }

        return DB::transaction(function () use ($courseId, $studentIds, $how, $withinSeats, $startsOn, $endsOn, $pay): int {
            $studentIds = $this->withoutStaff($courseId, $studentIds, $how);
            $withinSeats && $this->refuseIfFull($courseId, $studentIds);
            $tenant = $this->context->tenantId();
            $values = ['status' => $this->statusFor($startsOn, $endsOn), 'enrolled_at' => now(), 'method' => $how, 'starts_on' => $startsOn, 'ends_on' => $endsOn];
            /** @var list<string> $entered */
            $entered = [];

            foreach (array_chunk(array_values(array_unique($studentIds)), 500) as $chunk) {
                // Quien estaba y salió, vuelve; quien lo probaba, entra del todo; quien está, se queda como está
                /** @var array<string, string> $was */
                $was = DB::table('enrollments')->where('course_id', $courseId)->whereIn('student_id', $chunk)->lockForUpdate()->pluck('status', 'student_id')->all();
                $back = array_keys(array_filter($was, fn (string $status): bool => in_array($status, ['CANCELLED', 'TRIAL', 'ENDED'], true)));
                DB::table('enrollments')->where('course_id', $courseId)->whereIn('student_id', $back)->update($values);
                $new = array_values(array_diff($chunk, array_keys($was)));
                $new === [] || DB::table('enrollments')->insertOrIgnore(array_map(fn (string $id): array => [
                    ...$values, 'tenant_id' => $tenant, 'course_id' => $courseId, 'student_id' => $id,
                ], $new));
                array_push($entered, ...$back, ...$new);
            }

            if ($entered !== []) {
                DB::table('course_waitlist')->where('course_id', $courseId)->whereIn('student_id', $entered)->delete();
                $this->audit('course.enrolled', $courseId, ['how' => $how, 'students' => count($entered)]);
                $pay !== null && event(new EnrolledByHand($courseId, $entered, $pay, $startsOn));
                // A quien empieza otro día se le avisa ese día
                $values['status'] === 'ACTIVE' && $this->tell($courseId, $entered, $how);
            }

            return count($entered);
        });
    }

    /**
     * Quien dicta el curso no entra a él como alumno. A quien lo elige se le dice; si llega con su sección o su área, se queda enseñando.
     *
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    private function withoutStaff(string $courseId, array $studentIds, string $how): array
    {
        /** @var list<string> $staff */
        $staff = array_values(array_intersect(DB::table('course_teachers')->where('course_id', $courseId)->pluck('user_id')->all(), $studentIds));
        if ($staff === []) {
            return $studentIds;
        }
        if (in_array($how, ['person', 'list', 'key', 'self'], true)) {
            $names = implode(', ', array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->students->describe($staff)));
            throw ValidationException::withMessages([$how === 'key' ? 'key' : 'seats' => in_array($how, ['key', 'self'], true) ? 'Tú dictas este curso: no puedes ser también su alumno.' : "$names dicta este curso: no puede ser también su alumno."]);
        }

        return array_values(array_diff($studentIds, $staff));
    }

    private function statusFor(?string $startsOn, ?string $endsOn): string
    {
        $today = $this->clock->today();

        return match (true) {
            $endsOn !== null && $today > $endsOn => 'ENDED',
            $startsOn !== null && $today < $startsOn => 'PENDING',
            default => 'ACTIVE',
        };
    }

    /** @param list<string> $students */
    private function tell(string $courseId, array $students, string $how): void
    {
        $title = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)->selectRaw("v.snapshot->'course'->>'title' as title")->value('title');
        is_string($title) && event(new StudentsEnrolled($courseId, $title, $students, $how));
    }

    /** Desde cuándo y hasta cuándo entra alguien que ya está. Quien terminó por fecha vuelve si se le alarga. */
    public function setDates(string $courseId, string $studentId, ?string $startsOn, ?string $endsOn): void
    {
        DB::transaction(function () use ($courseId, $studentId, $startsOn, $endsOn): void {
            $was = DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->whereIn('status', ['ACTIVE', 'PENDING', 'ENDED'])->lockForUpdate()->value('status') ?? abort(404);
            $status = $this->statusFor($startsOn, $endsOn);
            $status === 'ACTIVE' && $was !== 'ACTIVE' && $this->refuseIfFull($courseId, [$studentId]);
            DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->update(['starts_on' => $startsOn, 'ends_on' => $endsOn, 'status' => $status]);
            $this->audit('course.dates_set', $courseId, ['student' => $studentId]);
            $status === 'ACTIVE' && $was === 'PENDING' && $this->tell($courseId, [$studentId], 'person');
            $was === 'ACTIVE' && $status !== 'ACTIVE' && event(new SeatFreed($courseId));
        });
    }

    /** Lo que cambió con el día: a quien ya le toca, entra; a quien se le acabó, sale y conserva lo que hizo. */
    public function turn(): void
    {
        $today = $this->clock->today();
        DB::transaction(function () use ($today): void {
            $over = DB::table('enrollments')->whereIn('status', ['ACTIVE', 'PENDING'])->where('ends_on', '<', $today)->lockForUpdate()->get(['id', 'course_id']);
            DB::table('enrollments')->whereIn('id', $over->pluck('id')->all())->update(['status' => 'ENDED']);
            $in = DB::table('enrollments')->where('status', 'PENDING')->where('starts_on', '<=', $today)->lockForUpdate()->get(['id', 'course_id', 'student_id', 'method']);
            DB::table('enrollments')->whereIn('id', $in->pluck('id')->all())->update(['status' => 'ACTIVE']);
            foreach ($in->groupBy(fn (object $e): string => "$e->course_id|$e->method") as $key => $people) {
                [$course, $how] = explode('|', (string) $key);
                $this->tell($course, array_values($people->map(fn (object $e): string => (string) $e->student_id)->all()), $how);
            }
            foreach ($over->pluck('course_id')->unique() as $course) {
                event(new SeatFreed((string) $course));
            }
        });
    }

    public function studying(): array
    {
        /** @var list<string> */
        return DB::table('enrollments')->where('status', 'ACTIVE')->distinct()->pluck('student_id')->all();
    }

    public function inside(): array
    {
        $inside = [];
        foreach (DB::table('enrollments')->whereIn('status', self::INSIDE)->get(['course_id', 'student_id']) as $e) {
            $inside[(string) $e->course_id][] = (string) $e->student_id;
        }

        return $inside;
    }

    /**
     * Pegar una lista de correos o códigos, uno por línea, copiada de Excel.
     *
     * @return array{added: int, unknown: list<string>}
     */
    public function enrollList(string $courseId, string $text, ?string $startsOn = null, ?string $endsOn = null, HandPay $pay = new HandPay): array
    {
        $lines = array_values(array_unique(array_filter(array_map(
            fn (string $line): string => trim((string) preg_replace('/[\t;,].*$/u', '', $line)),
            preg_split('/\R/u', $text) ?: [],
        ), fn (string $line): bool => $line !== '')));
        $found = $this->students->findStudents(array_slice($lines, 0, 2000));

        return [
            'added' => $this->enroll($courseId, array_values(array_filter($found)), 'list', withinSeats: true, startsOn: $startsOn, endsOn: $endsOn, pay: $pay),
            'unknown' => array_keys(array_filter($found, fn (?string $id): bool => $id === null)),
        ];
    }

    /** @param list<string> $studentIds */
    private function refuseIfFull(string $courseId, array $studentIds): void
    {
        // Con el curso bloqueado, dos que inscriben a la vez no pasan juntos del último cupo
        $seats = DB::table('courses')->where('id', $courseId)->lockForUpdate()->value('seats');
        if (! is_int($seats)) {
            return;
        }
        $inside = DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->pluck('student_id')->all();
        $free = max(0, $seats - count($inside));
        $new = count(array_diff(array_unique($studentIds), $inside));
        if ($new > $free) {
            throw ValidationException::withMessages(['seats' => $free === 0 ? 'El curso ya llenó sus cupos. Puedes subirlos en Ajustes.'
                : ($free === 1 ? 'Queda 1 cupo' : "Quedan $free cupos")." y quieres inscribir a $new. Puedes subirlos en Ajustes."]);
        }
    }

    /** Entra solo, con la clave que le dio su docente. */
    public function join(string $studentId, string $key): string
    {
        return $this->context->elevate(fn (): string => DB::transaction(function () use ($studentId, $key): string {
            $id = DB::table('courses')->whereRaw('lower(enroll_key) = lower(?)', [$key])->where('status', 'PUBLISHED')->value('id');
            $problem = is_string($id) ? $this->closed([$id])[$id] ?? null : 'Esa clave no es de ningún curso. Revísala y vuelve a intentar.';
            if ($problem !== null) {
                // «full» le dice a la pantalla que puede ofrecer la lista de espera
                throw ValidationException::withMessages(['key' => $problem, ...($problem === self::FULL ? ['full' => $problem] : [])]);
            }
            $this->enroll((string) $id, [$studentId], 'key', withinSeats: true, pay: new HandPay(alone: true));

            return (string) $id;
        }));
    }

    public function joinable(): bool
    {
        return DB::table('courses')->whereNotNull('enroll_key')->where('status', 'PUBLISHED')->exists();
    }

    public function closed(array $courseIds): array
    {
        $today = $this->clock->today();
        $closed = [];
        $rows = DB::table('courses as c')->whereIn('id', $courseIds)->get(['id', 'status', 'ends_on', 'enroll_from', 'enroll_until', 'seats',
            DB::raw("(select count(*) from enrollments e where e.course_id = c.id and e.status = 'ACTIVE') as taken")]);
        foreach ($rows as $c) {
            $problem = match (true) {
                $c->status === 'ARCHIVED', $c->ends_on !== null && $today > $c->ends_on => 'Este curso ya terminó.',
                $c->enroll_from !== null && $today < $c->enroll_from => 'Las inscripciones abren el '.self::day($c->enroll_from).'.',
                $c->enroll_until !== null && $today > $c->enroll_until => 'Las inscripciones cerraron el '.self::day($c->enroll_until).'.',
                $c->seats !== null && (int) $c->taken >= $c->seats => self::FULL,
                default => null,
            };
            $problem === null || $closed[(string) $c->id] = $problem;
        }

        return $closed;
    }

    private static function day(string $date): string
    {
        $day = Carbon::parse($date);
        $day->locale('es');

        return $day->isoFormat('D [de] MMMM');
    }

    /** Sus alumnos de hoy entran ya; los que se agreguen a la sección después, también. */
    public function linkGroup(string $courseId, string $groupId, HandPay $pay = new HandPay): int
    {
        return DB::transaction(function () use ($courseId, $groupId, $pay): int {
            DB::table('course_groups')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'group_id' => $groupId]);

            /** @var list<string> $members */
            $members = DB::table('group_members')->where('group_id', $groupId)->pluck('user_id')->all();

            return $this->enroll($courseId, $members, 'group', withinSeats: true, pay: $pay);
        });
    }

    /** Quitar la sección no saca a nadie: sus alumnos se quitan uno por uno, si hace falta. */
    public function unlinkGroup(string $courseId, string $groupId): void
    {
        DB::table('course_groups')->where('course_id', $courseId)->where('group_id', $groupId)->delete();
    }

    public function letTry(string $courseId, string $studentId, int $freeSections): void
    {
        $trial = ['status' => 'TRIAL', 'method' => 'trial', 'free_sections' => $freeSections, 'enrolled_at' => now()];
        if (DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->where('status', 'CANCELLED')->update($trial) === 0) {
            DB::table('enrollments')->insertOrIgnore([...$trial, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'student_id' => $studentId]);
        }
    }

    public function tried(string $studentId): array
    {
        /** @var list<string> */
        return DB::table('enrollments')->where('student_id', $studentId)->where('status', 'TRIAL')->pluck('course_id')->all();
    }

    public function trying(): array
    {
        return DB::table('enrollments')->where('status', 'TRIAL')->groupBy('course_id')->selectRaw('course_id, count(*) as people')->pluck('people', 'course_id')->map(fn (mixed $n): int => is_numeric($n) ? (int) $n : 0)->all();
    }

    /** Sale del curso; su avance se guarda por si vuelve. */
    public function remove(string $courseId, string $studentId): void
    {
        DB::transaction(function () use ($courseId, $studentId): void {
            if (DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->whereIn('status', ['ACTIVE', 'PENDING', 'ENDED'])->update(['status' => 'CANCELLED', 'starts_on' => null, 'ends_on' => null]) > 0) {
                $this->audit('course.unenrolled', $courseId, ['student' => $studentId]);
                event(new StudentRemoved($courseId, $studentId));
                event(new SeatFreed($courseId));
            }
        });
    }

    public function brochure(?array $courseIds = null, bool $covers = false, bool $open = false): array
    {
        $courses = [];
        $rows = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->when($courseIds !== null, fn ($q) => $q->whereIn('c.id', $courseIds ?? []), fn ($q) => $q->where('c.status', 'PUBLISHED'))->get(['c.id', 'c.status', 'c.category', 'c.starts_on', 'c.ends_on', 'v.snapshot']);
        $today = $this->clock->today();
        foreach ($rows as $row) {
            $id = $row->id;
            $snapshot = LearnerCourse::decode((string) $row->snapshot);
            $sections = [];
            foreach ($snapshot['sections'] as $section) {
                $shown = count(array_filter($section['items'], fn (array $i): bool => ! $i['hidden'] && ItemType::from($i['type'])->counts()));
                $shown > 0 && $sections[] = ['title' => (string) $section['title'], 'items' => $shown];
            }
            $courses[(string) $id] = ['id' => (string) $id, 'title' => (string) $snapshot['course']['title'], 'summary' => $snapshot['course']['summary'], 'cover' => $covers ? $snapshot['course']['cover'] ?? null : null, 'drawing' => $snapshot['course']['drawing'] ?? null, 'world' => $snapshot['course']['world'] ?? null, 'sections' => $sections,
                'category' => $row->category, 'difficulty' => $snapshot['course']['difficulty'] ?? null, 'goals' => $snapshot['course']['goals'] ?? null,
                'mode' => $snapshot['course']['mode'] ?? null, 'hours' => $snapshot['course']['hours'] ?? null, 'starts_on' => $row->starts_on,
                'over' => $row->status === 'ARCHIVED' || ($row->ends_on !== null && $today > $row->ends_on)];
        }
        uasort($courses, fn (array $a, array $b): int => strcasecmp(Str::ascii($a['title']), Str::ascii($b['title'])));

        /** @var array<string, array{id: string, title: string, summary: string|null, cover: array<string, mixed>|null, drawing: string|null, world: int|null, sections: list<array{title: string, items: int}>, category: string|null, difficulty: string|null, goals: string|null, mode: string|null, hours: int|null, starts_on: string|null, over: bool}> */
        return $covers ? $this->scenes->linked($courses, $open) : $courses;
    }

    public function modules(string $courseId): array
    {
        $filled = DB::table('course_items')->where('course_id', $courseId)->distinct()->pluck('section_id')->flip();
        $draft = DB::table('course_sections')->where('course_id', $courseId)->where('is_hidden', false)->orderBy('position')->orderBy('id')->get(['id', 'title'])
            ->map(fn (object $s): array => ['id' => (string) $s->id, 'title' => (string) $s->title, 'content' => $filled->has($s->id)])->all();
        $snapshot = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)->value('v.snapshot');

        return ['draft' => array_values($draft), 'published' => is_string($snapshot) ? LearnerCourse::modules(LearnerCourse::decode($snapshot)) : []];
    }

    /** @return array<int, array<string, mixed>> todos los que están o estuvieron, con cómo entraron y sus fechas */
    public function participants(string $courseId): array
    {
        $rows = DB::table('enrollments')->where('course_id', $courseId)->get(['id', 'student_id', 'status', 'method', 'starts_on', 'ends_on', 'enrolled_at']);
        /** @var list<string> $ids */
        $ids = $rows->pluck('student_id')->all();
        $people = $this->students->describe($ids);
        $snapshot = LastVersion::get($courseId);
        $decoded = $snapshot['snapshot'] ?? null;
        $progress = DB::table('enrollment_progress')->where('course_id', $courseId)->get(['enrollment_id', 'item_id'])
            ->groupBy('enrollment_id')->map(fn ($items): array => array_fill_keys($items->pluck('item_id')->all(), true));

        return $rows->map(fn (object $row): array => [
            'id' => $row->student_id, ...($people[$row->student_id] ?? ['first_name' => '', 'last_name' => '', 'email' => null, 'code' => null]),
            'status' => $row->status, 'method' => $row->method, 'since' => $row->enrolled_at, 'starts_on' => $row->starts_on, 'ends_on' => $row->ends_on,
            'progress' => $decoded === null ? 0 : LearnerCourse::progress($decoded, $progress->get($row->id, [])),
        ])->sortBy(fn (array $p): string => mb_strtolower("{$p['last_name']} {$p['first_name']}"))->values()->all();
    }

    /** @param array<string, mixed> $changes */
    private function audit(string $action, string $courseId, array $changes): void
    {
        DB::table('audit_events')->insert([
            'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
            'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $courseId, 'changes_json' => json_encode($changes, JSON_THROW_ON_ERROR),
        ]);
    }
}
