<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los de toda la institución y los de una categoría los escribe el administrador; los de un curso, quien lo dicta o el administrador. */
final readonly class Announcements
{
    public function __construct(private AuditTrail $audit, private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseCategories $categories, private ChildClassrooms $classrooms, private Recipients $recipients, private StudentDirectory $people, private Notifier $notifier) {}

    /** @return list<array<string, mixed>> los que esperan que quien mira los confirme y, después, los más nuevos */
    public function list(?string $courseId = null): array
    {
        return $this->page($courseId)['data'];
    }

    /**
     * @param  string|null  $courseId  solo los de ese curso, para su pestaña
     * @return array{data: list<array<string, mixed>>, total: int}
     */
    public function page(?string $courseId = null, int $page = 1, int $size = 50): array
    {
        $me = $this->person->id();
        $asked = $this->askedOf();
        $found = DB::table('announcements as a')->leftJoin('courses as c', 'c.id', '=', 'a.course_id')->leftJoin('course_categories as k', 'k.id', '=', 'a.category_id')->leftJoin('course_categories as m', 'm.id', '=', 'k.parent_id')
            ->when($courseId !== null, fn (Builder $q) => $q->where('a.course_id', $courseId))
            // La base ya limita al alumno a lo suyo; a un docente le muestra todo, y aquí se queda con lo de sus cursos
            ->when($this->person->role() === 'TEACHER', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('a.author_id', $me)->orWhereIn('a.course_id', array_keys($this->courses->taught()))
                ->orWhereIn('a.category_id', fn (Builder $x) => $x->from('course_categories as g')->join('courses as o', 'o.category', '=', 'g.name')->whereIn('o.id', array_keys($this->courses->taught()))->selectRaw('unnest(array[g.id, g.parent_id])'))
                ->orWhere(fn (Builder $x) => $x->whereNull('a.course_id')->whereNull('a.category_id')->whereIn('a.audience', ['ALL', 'TEACHERS']))))
            // El que espera su hora solo lo ve quien puede retirarlo
            ->when(! $this->person->isAdministrator(), fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('a.author_id', $me)->orWhereRaw('a.publish_at <= now()')))
            // Lo que se le lee a un niño no le abre el texto que era para su familia
            ->when($this->person->role() === 'STUDENT', fn (Builder $q) => $q->where('a.audience', '<>', 'PARENTS'))
            ->where(fn (Builder $w) => $w->whereNull('a.expires_at')->orWhere('a.expires_at', '>', now()))
            ->when($asked !== [], fn (Builder $q) => $q->orderByRaw('(a.needs_ack and a.author_id <> ? and a.publish_at <= now() and a.audience in (?, ?)'.($this->person->role() === 'TEACHER' ? ' and a.course_id is null and a.category_id is null' : '').' and not exists (select 1 from announcement_acks y where y.announcement_id = a.id and y.user_id = ?)) desc', [$me, ...$asked, $me]))
            ->orderByDesc('a.publish_at')->orderBy('a.id');
        $total = $found->clone()->reorder()->count();
        $rows = $found->forPage($page, $size)->get(['a.id', 'a.title', 'a.body', 'a.audience', 'a.course_id', 'a.author_id', 'a.publish_at', 'a.expires_at', 'a.needs_ack', 'a.spoken', 'a.popup', 'a.category_id', 'a.goes_to', 'a.goes_text', 'c.title as course', DB::raw("nullif(concat_ws(' › ', m.name, k.name), '') as category"), DB::raw('a.publish_at > now() as waits')]);
        $acked = DB::table('announcement_acks')->whereIn('announcement_id', $rows->where('needs_ack', true)->pluck('id')->all())->get(['announcement_id', 'user_id'])->groupBy('announcement_id');
        $counted = [];
        $names = $this->context->elevate(fn () => DB::table('users')->whereIn('id', $rows->pluck('author_id')->unique()->all())->selectRaw("id, first_name || ' ' || last_name as name")->pluck('name', 'id'));

        return ['total' => $total, 'data' => array_values($rows->map(function (stdClass $a) use ($me, $names, $acked, &$counted): array {
            $mine = $a->author_id === $me || $this->person->isAdministrator();
            $done = $acked->get($a->id)?->pluck('user_id')->all() ?? [];
            $counts = null;
            if ($a->needs_ack && $mine && ! $a->waits) {
                $all = $counted["$a->audience|$a->course_id|$a->category_id|$a->author_id"] ??= $this->recipients->confirming($a->audience, $a->course_id, $a->category_id, $a->author_id);
                $counts = ['done' => count(array_intersect($all, $done)), 'of' => count($all)];
            }

            return [
                'id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'audience' => $a->audience, 'course' => $a->course, 'course_id' => $a->course_id, 'category' => $a->category, 'category_id' => $a->category_id, 'author' => $names[$a->author_id] ?? '', 'at' => $a->publish_at, 'until' => $a->expires_at,
                'mine' => $mine, 'spoken' => $a->spoken, 'acks' => $counts, 'popup' => $a->popup, 'waits' => $a->waits, 'goes_to' => $a->goes_to, 'goes_text' => $a->goes_text,
                // Null: no es para quien mira, o no se le pide
                'acked' => $this->isAsked($a) ? in_array($me, $done, true) : null,
            ];
        })->all())];
    }

    public function publish(string $title, string $body, string $audience, ?string $courseId, ?string $until, bool $email, bool $needsAck = false, ?string $spoken = null, bool $popup = false, ?string $categoryId = null, ?string $goesTo = null, ?string $goesText = null, ?string $from = null): void
    {
        abort_if($categoryId !== null && ! in_array($categoryId, array_column($this->categories->all(), 'id'), true), 404);
        $courseId === null ? abort_unless($this->person->isAdministrator(), 403, 'Elige uno de tus cursos.') : $this->courses->authorize($courseId);
        $id = (string) Str::uuid();
        DB::table('announcements')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'title' => $title, 'body' => $body, 'audience' => $audience, 'needs_ack' => $needsAck, 'spoken' => $spoken, 'popup' => $popup, 'course_id' => $courseId, 'category_id' => $categoryId,
            'goes_to' => $goesTo, 'goes_text' => $goesTo === null ? null : ($goesText ?? 'Ver más'), ...($from === null ? [] : ['publish_at' => Carbon::parse($from)]),
            'author_id' => $this->person->id(), 'by_email' => $email, 'expires_at' => $until === null ? null : Carbon::parse($until)]);
        $this->audit->note('announcement.published', 'announcement', $id, ['name' => $title]);
        SendAnnouncement::dispatch((string) $this->context->tenantId(), $id)->afterCommit()->delay($from === null ? null : Carbon::parse($from)->addSeconds(2));
    }

    /** Lo retira también de los avisos de cada quien. Un correo que ya salió no se puede traer de vuelta. */
    public function remove(string $id): void
    {
        $row = DB::table('announcements')->where('id', $id)->first(['author_id', 'title']) ?? abort(404);
        abort_unless($row->author_id === $this->person->id() || $this->person->isAdministrator(), 403, 'Este anuncio lo escribió otra persona.');
        $this->context->elevate(fn () => DB::transaction(function () use ($id, $row): void {
            DB::table('announcements')->where('id', $id)->delete();
            $this->audit->note('announcement.removed', 'announcement', $id, ['name' => $row->title]);
            DB::table('notifications')->whereRaw('starts_with(dedupe_key, ?)', [SendAnnouncement::key($id)])->delete();
        }));
    }

    /**
     * Los que se ponen delante al entrar y todavía no cerró, del más nuevo al más antiguo.
     *
     * @return list<array{id: string, title: string, body: string, at: string, ack: bool, goes_to: string|null, goes_text: string|null}> ack: se le pide confirmar
     */
    public function entering(): array
    {
        $me = $this->person->id();
        $role = $this->person->role();

        return array_values(DB::table('announcements as a')->where('a.popup', true)->where('a.author_id', '<>', $me)
            ->where(fn (Builder $w) => $w->whereNull('a.expires_at')->orWhere('a.expires_at', '>', now()))->whereRaw('a.publish_at <= now()')
            ->whereNotExists(fn (Builder $q) => $q->from('announcement_closed as c')->whereColumn('c.announcement_id', 'a.id')->where('c.user_id', $me))
            // La base ya limita al alumno y a la familia a lo suyo; al personal le muestra todo, y aquí se queda con lo que es para él
            ->when($role === 'STUDENT', fn (Builder $q) => $q->where('a.audience', '<>', 'PARENTS'))
            ->when(! in_array($role, ['STUDENT', 'PARENT'], true), fn (Builder $q) => $q->whereNull('a.course_id')->whereNull('a.category_id')->whereIn('a.audience', $role === 'TEACHER' ? ['ALL', 'TEACHERS'] : ['ALL']))
            ->orderByDesc('a.publish_at')->limit(5)
            ->get(['a.id', 'a.title', 'a.body', 'a.publish_at', 'a.needs_ack', 'a.audience', 'a.course_id', 'a.category_id', 'a.author_id', 'a.goes_to', 'a.goes_text', DB::raw('exists(select 1 from announcement_acks k where k.announcement_id = a.id and k.user_id = app.user_id()) as acked')])
            ->map(fn (stdClass $a): array => ['id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'at' => $a->publish_at, 'ack' => ! $a->acked && $this->isAsked($a), 'goes_to' => $a->goes_to, 'goes_text' => $a->goes_text])->all());
    }

    /** Cerró la ventana: no vuelve a salirle, en ningún equipo. No cuenta como confirmar que lo leyó. */
    public function close(string $id): void
    {
        abort_unless(DB::table('announcements')->where('id', $id)->where('popup', true)->exists(), 404);
        DB::table('announcement_closed')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'announcement_id' => $id, 'user_id' => $this->person->id()]);
    }

    /** Dice que lo leyó. */
    public function acknowledge(string $id): void
    {
        $a = DB::table('announcements')->where('id', $id)->whereRaw('publish_at <= now()')->where(fn (Builder $w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', now()))->first(['needs_ack', 'audience', 'course_id', 'category_id', 'author_id']);
        abort_unless($a !== null && $this->isAsked($a), 404);
        DB::table('announcement_acks')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'announcement_id' => $id, 'user_id' => $this->person->id()]);
    }

    /** @return list<array{id: string, name: string, family: bool, students: string}> quienes todavía no confirman; de una familia, sus hijos */
    public function missing(string $id): array
    {
        $a = $this->asking($id);
        $left = $this->unconfirmed($id, $a);
        $families = in_array($a->audience, ['ALL', 'PARENTS'], true) ? array_intersect_key($this->recipients->families($a->course_id, $a->category_id), array_flip($left)) : [];
        $names = array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique([...$left, ...array_merge(...array_values($families))]))));
        $list = array_map(fn (string $who): array => ['id' => $who, 'name' => $names[$who] ?? '', 'family' => isset($families[$who]), 'students' => implode(', ', array_map(fn (string $s): string => $names[$s] ?? '', $families[$who] ?? []))], $left);
        usort($list, fn (array $x, array $y): int => strcoll(mb_strtolower($x['name']), mb_strtolower($y['name'])));

        return $list;
    }

    /** Una vez al día como mucho, aunque se pida más. */
    public function remind(string $id): void
    {
        $a = $this->asking($id);
        $this->notifier->send($this->unconfirmed($id, $a), 'ANNOUNCEMENT', "Falta que confirmes: «{$a->title}»", 'La institución te pide que lo leas y toques «Enterado».', '/anuncios', SendAnnouncement::key($id).':'.now('America/Lima')->toDateString());
    }

    /** @return array<string, string> lo que se les lee en voz alta a los niños */
    public function spoken(): array
    {
        /** @var array<string, string> */
        return DB::table('announcements')->whereNotNull('spoken')->orderByDesc('publish_at')->limit(5)->pluck('spoken', 'id')->all();
    }

    /** @return array{}|array{string, string} los públicos de los anuncios que quien mira puede tener por confirmar; vacío, ninguno */
    private function askedOf(): array
    {
        return match ($this->person->role()) {
            'PARENT' => ['ALL', 'PARENTS'],
            'TEACHER' => ['ALL', 'TEACHERS'],
            'STUDENT' => $this->classrooms->children([$this->person->id()]) === [] ? ['ALL', 'STUDENTS'] : [],
            default => [],
        };
    }

    /** ¿A quien mira se le pide confirmar este anuncio? Lo que es de otro curso ya lo esconde la base. */
    private function isAsked(stdClass $a): bool
    {
        return $a->needs_ack && $a->author_id !== $this->person->id() && match ($this->person->role()) {
            'PARENT' => in_array($a->audience, ['ALL', 'PARENTS'], true),
            'TEACHER' => $a->course_id === null && $a->category_id === null && in_array($a->audience, ['ALL', 'TEACHERS'], true),
            'STUDENT' => in_array($a->audience, ['ALL', 'STUDENTS'], true) && $this->classrooms->children([$this->person->id()]) === [],
            default => false,
        };
    }

    /** El anuncio que pide confirmar, si quien mira lo escribió o administra. */
    private function asking(string $id): stdClass
    {
        $a = DB::table('announcements')->where('id', $id)->first(['title', 'author_id', 'audience', 'course_id', 'category_id', 'needs_ack', DB::raw('publish_at > now() as waits')]) ?? abort(404);
        abort_unless($a->author_id === $this->person->id() || $this->person->isAdministrator(), 403, 'Este anuncio lo escribió otra persona.');
        abort_unless($a->needs_ack && ! $a->waits, 404);

        return $a;
    }

    /** @return list<string> */
    private function unconfirmed(string $id, stdClass $a): array
    {
        return array_values(array_diff($this->recipients->confirming($a->audience, $a->course_id, $a->category_id, $a->author_id), DB::table('announcement_acks')->where('announcement_id', $id)->pluck('user_id')->all()));
    }
}
