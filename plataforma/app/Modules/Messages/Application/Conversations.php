<?php

declare(strict_types=1);

namespace App\Modules\Messages\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Messages\Domain\Events\MessageSent;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Una familia y un docente, o la administración, hablan de un alumno. Cada conversación la leen solo ellos: la base no se la
 * muestra a nadie más. Se escribe mientras haya motivo: el vínculo confirmado y, si es un docente, un curso con ese alumno.
 */
final readonly class Conversations
{
    /** Mensajes de una conversación que llegan cada vez. */
    private const int SHOWN = 100;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private Guardianship $family, private CourseDirectory $courses, private StudentDirectory $people) {}

    /** @return array{data: list<array<string, mixed>>, total: int} la más reciente primero */
    public function list(int $page = 1, int $size = 100): array
    {
        $rows = DB::table('family_threads')->orderByDesc('last_at')->orderBy('id')->forPage($page, $size)->get();
        $last = DB::table('family_messages')->whereIn('thread_id', $rows->pluck('id')->all())->selectRaw('distinct on (thread_id) thread_id, author_id, body')->orderBy('thread_id')->orderByDesc('created_at')->get()->keyBy('thread_id');
        $names = $this->names($rows->all());

        return ['total' => DB::table('family_threads')->count(), 'data' => array_values($rows->map(fn (stdClass $t): array => [...$this->shown($t, $names), 'last' => Str::limit(Marks::plain($last[$t->id]->body ?? ''), 90), 'last_mine' => ($last[$t->id]->author_id ?? null) === $this->person->id()])->all())];
    }

    /**
     * @param  int  $times  cuántas veces se pidió ver los anteriores, contando la primera
     * @return array<string, mixed> con sus últimos mensajes, que quedan leídos, y cuántos hay en total
     */
    public function open(string $threadId, int $times = 1): array
    {
        $thread = DB::table('family_threads')->where('id', $threadId)->first() ?? abort(404);
        $mine = $this->isFamily() ? 'guardian_unread' : 'staff_unread';
        if ($thread->$mine > 0) {
            DB::table('family_threads')->where('id', $threadId)->update([$mine => 0]);
            $thread->$mine = 0;
        }
        $messages = DB::table('family_messages')->where('thread_id', $threadId)->orderByDesc('created_at')->limit(self::SHOWN * $times)->get()->reverse();
        /** @var list<string> $authors */
        $authors = $messages->pluck('author_id')->unique()->values()->all();
        $who = $this->describe($authors);

        return [...$this->shown($thread, $this->names([$thread])), 'can_write' => $this->mayWrite($thread->student_id, $thread->guardian_id, $thread->staff_id),
            'total' => DB::table('family_messages')->where('thread_id', $threadId)->count(),
            'messages' => array_values($messages->map(fn (stdClass $m): array => ['id' => $m->id, 'mine' => $m->author_id === $this->person->id(), 'author' => $who[$m->author_id] ?? '', 'body' => $m->body, 'at' => $m->created_at])->all())];
    }

    /**
     * A quién se le puede escribir: la familia, a los docentes de su hijo y a la administración; el docente, a las familias de
     * sus alumnos; el administrador, a cualquier familia.
     *
     * @return list<array{student_id: string, student: string, person_id: string|null, person: string, detail: string}>
     */
    public function contacts(string $text): array
    {
        $list = [];
        if ($this->isFamily()) {
            foreach ($this->family->children() as $child) {
                [$titles, $teachers] = $this->context->elevate(function () use ($child): array {
                    $titles = $this->courses->attended($child['id']);

                    return [$titles, $this->courses->teachers(array_keys($titles))];
                });
                $names = $this->describe(array_keys($teachers));
                foreach ($teachers as $id => $courses) {
                    $list[] = $this->contact($child['id'], "{$child['first_name']} {$child['last_name']}", $id, $names[$id] ?? '', implode(', ', array_map(fn (string $c): string => $titles[$c], $courses)));
                }
                $list[] = $this->contact($child['id'], "{$child['first_name']} {$child['last_name']}", null, '', '');
            }

            return $list;
        }
        $families = $this->family->familiesOf($this->myStudents());
        $names = $this->describe([...array_keys($families), ...array_merge(...array_values($families))]);
        foreach ($families as $guardian => $students) {
            foreach ($students as $student) {
                $list[] = $this->contact($student, $names[$student] ?? '', $guardian, $names[$guardian] ?? '', '');
            }
        }
        $words = array_filter(explode(' ', Str::ascii(mb_strtolower($text))));
        $list = array_filter($list, function (array $c) use ($words): bool {
            $all = Str::ascii(mb_strtolower("{$c['student']} {$c['person']}"));

            return array_all($words, fn (string $w): bool => str_contains($all, $w));
        });

        return array_slice(array_values($list), 0, 30);
    }

    /** @return string la conversación, nueva o la que ya había */
    public function start(string $studentId, ?string $personId, string $body): string
    {
        [$guardian, $staff] = match ($this->person->role()) {
            'PARENT' => [$this->person->id(), $personId],
            'TEACHER' => [$personId ?? abort(404), $this->person->id()],
            default => [$personId ?? abort(404), null],
        };
        abort_unless($this->mayWrite($studentId, $guardian, $staff), 404);

        return DB::transaction(function () use ($studentId, $guardian, $staff, $body): string {
            $key = ['student_id' => $studentId, 'guardian_id' => $guardian, 'staff_id' => $staff];
            DB::table('family_threads')->insertOrIgnore(['id' => (string) Str::uuid(), 'tenant_id' => $this->context->tenantId(), ...$key]);
            $id = (string) DB::table('family_threads')->where($key)->value('id');
            $this->write($id, $body);

            return $id;
        });
    }

    public function reply(string $threadId, string $body): void
    {
        $t = DB::table('family_threads')->where('id', $threadId)->first() ?? abort(404);
        abort_unless($this->mayWrite($t->student_id, $t->guardian_id, $t->staff_id), 403, 'Esta conversación ya se cerró: puedes leerla, pero no escribir.');
        DB::transaction(fn () => $this->write($threadId, $body));
    }

    private function write(string $threadId, string $body): void
    {
        $thread = DB::table('family_threads')->where('id', $threadId)->lockForUpdate()->first() ?? abort(404);
        $message = (string) Str::uuid();
        DB::table('family_messages')->insert(['id' => $message, 'tenant_id' => $this->context->tenantId(), 'thread_id' => $threadId, 'author_id' => $this->person->id(), 'body' => $body]);
        [$mine, $theirs] = $this->isFamily() ? ['guardian_unread', 'staff_unread'] : ['staff_unread', 'guardian_unread'];
        // Quien responde ya leyó lo anterior. El contador se detiene antes de llenarse
        DB::table('family_threads')->where('id', $threadId)->update(['last_at' => now(), $mine => 0, $theirs => min(999, $thread->$theirs + 1)]);
        if ($thread->$theirs > 0) {
            return;
        }
        $to = match (true) {
            ! $this->isFamily() => [$thread->guardian_id],
            $thread->staff_id !== null => [$thread->staff_id],
            default => $this->context->elevate(fn (): array => $this->people->withRole('COORDINATOR')),
        };
        $names = $this->describe([$this->person->id(), $thread->student_id]);
        DB::afterCommit(fn () => event(new MessageSent($threadId, $message, $to, $names[$this->person->id()] ?? '', $names[$thread->student_id] ?? '')));
    }

    private function mayWrite(string $studentId, string $guardianId, ?string $staffId): bool
    {
        if (! isset($this->family->familiesOf([$studentId])[$guardianId])) {
            return false;
        }

        return $staffId === null || $this->context->elevate(fn (): bool => isset($this->courses->teachers(array_keys($this->courses->attended($studentId)))[$staffId]) && $this->people->only([$staffId], 'TEACHER') !== []);
    }

    /** @return list<string>|null null: todos */
    private function myStudents(): ?array
    {
        if ($this->person->isAdministrator()) {
            return null;
        }

        return array_values(array_unique(array_merge(...array_map(fn (string $c): array => $this->courses->students($c), array_keys($this->courses->taught())))));
    }

    private function isFamily(): bool
    {
        return $this->person->role() === 'PARENT';
    }

    /**
     * @param  array<string, string>  $names
     * @return array<string, mixed>
     */
    private function shown(stdClass $t, array $names): array
    {
        $other = $this->isFamily() ? $t->staff_id : $t->guardian_id;

        return ['id' => $t->id, 'student_id' => $t->student_id, 'student' => $names[$t->student_id] ?? '', 'with' => $other === null ? null : ($names[$other] ?? ''), 'at' => $t->last_at, 'unread' => $this->isFamily() ? $t->guardian_unread : $t->staff_unread];
    }

    /** @return array{student_id: string, student: string, person_id: string|null, person: string, detail: string} */
    private function contact(string $studentId, string $student, ?string $personId, string $person, string $detail): array
    {
        return ['student_id' => $studentId, 'student' => $student, 'person_id' => $personId, 'person' => $person, 'detail' => $detail];
    }

    /**
     * @param  array<int, stdClass>  $threads
     * @return array<string, string>
     */
    private function names(array $threads): array
    {
        return $this->describe(array_values(array_filter(array_merge(...array_map(fn (stdClass $t): array => [$t->student_id, $t->guardian_id, $t->staff_id], $threads)))));
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string> una familia no lee la tabla de personas: aquí solo llegan las de sus conversaciones
     */
    private function describe(array $ids): array
    {
        return $this->context->elevate(fn (): array => array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique($ids)))));
    }
}
