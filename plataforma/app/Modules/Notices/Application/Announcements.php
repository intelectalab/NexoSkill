<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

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

/** Los de toda la institución los escribe el administrador; los de un curso, quien lo dicta o el administrador. */
final readonly class Announcements
{
    public function __construct(private AuditTrail $audit, private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private Recipients $recipients, private StudentDirectory $people, private Notifier $notifier) {}

    /** @return list<array<string, mixed>> los más nuevos primero */
    public function list(): array
    {
        $me = $this->person->id();
        $rows = DB::table('announcements as a')->leftJoin('courses as c', 'c.id', '=', 'a.course_id')
            // La base ya limita al alumno a lo suyo; a un docente le muestra todo, y aquí se queda con lo de sus cursos
            ->when($this->person->role() === 'TEACHER', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('a.author_id', $me)->orWhereIn('a.course_id', array_keys($this->courses->taught()))
                ->orWhere(fn (Builder $x) => $x->whereNull('a.course_id')->whereIn('a.audience', ['ALL', 'TEACHERS']))))
            // Lo que se le lee a un niño no le abre el texto que era para su familia
            ->when($this->person->role() === 'STUDENT', fn (Builder $q) => $q->where('a.audience', '<>', 'PARENTS'))
            ->where(fn (Builder $w) => $w->whereNull('a.expires_at')->orWhere('a.expires_at', '>', now()))
            ->orderByDesc('a.publish_at')->limit(50)->get(['a.id', 'a.title', 'a.body', 'a.audience', 'a.course_id', 'a.author_id', 'a.publish_at', 'a.expires_at', 'a.needs_ack', 'a.spoken', 'c.title as course']);
        $acked = DB::table('announcement_acks')->whereIn('announcement_id', $rows->where('needs_ack', true)->pluck('id')->all())->get(['announcement_id', 'user_id'])->groupBy('announcement_id');
        $families = [];
        $names = $this->context->elevate(fn () => DB::table('users')->whereIn('id', $rows->pluck('author_id')->unique()->all())->selectRaw("id, first_name || ' ' || last_name as name")->pluck('name', 'id'));

        return array_values($rows->map(function (stdClass $a) use ($me, $names, $acked, &$families): array {
            $mine = $a->author_id === $me || $this->person->isAdministrator();
            $done = $acked->get($a->id)?->pluck('user_id')->all() ?? [];
            $counts = null;
            if ($a->needs_ack && $mine) {
                $all = $families[$a->course_id ?? ''] ??= array_keys($this->recipients->families($a->course_id));
                $counts = ['done' => count(array_intersect($all, $done)), 'of' => count($all)];
            }

            return [
                'id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'audience' => $a->audience, 'course' => $a->course, 'author' => $names[$a->author_id] ?? '', 'at' => $a->publish_at, 'until' => $a->expires_at,
                'mine' => $mine, 'spoken' => $a->spoken, 'acks' => $counts,
                // Solo confirma la familia: a los demás no se les pide
                'acked' => $a->needs_ack && $this->person->role() === 'PARENT' ? in_array($me, $done, true) : null,
            ];
        })->all());
    }

    public function publish(string $title, string $body, string $audience, ?string $courseId, ?string $until, bool $email, bool $needsAck = false, ?string $spoken = null, bool $popup = false): void
    {
        $courseId === null ? abort_unless($this->person->isAdministrator(), 403, 'Elige uno de tus cursos.') : $this->courses->authorize($courseId);
        $id = (string) Str::uuid();
        DB::table('announcements')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'title' => $title, 'body' => $body, 'audience' => $audience, 'needs_ack' => $needsAck && in_array($audience, ['ALL', 'PARENTS'], true), 'spoken' => $spoken, 'popup' => $popup, 'course_id' => $courseId,
            'author_id' => $this->person->id(), 'by_email' => $email, 'expires_at' => $until === null ? null : Carbon::parse($until)]);
        $this->audit->note('announcement.published', 'announcement', $id, ['name' => $title]);
        SendAnnouncement::dispatch((string) $this->context->tenantId(), $id)->afterCommit();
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
     * @return list<array{id: string, title: string, body: string, at: string, ack: bool}> ack: a esta familia se le pide confirmar
     */
    public function entering(): array
    {
        $me = $this->person->id();
        $role = $this->person->role();

        return array_values(DB::table('announcements as a')->where('a.popup', true)->where('a.author_id', '<>', $me)
            ->where(fn (Builder $w) => $w->whereNull('a.expires_at')->orWhere('a.expires_at', '>', now()))
            ->whereNotExists(fn (Builder $q) => $q->from('announcement_closed as c')->whereColumn('c.announcement_id', 'a.id')->where('c.user_id', $me))
            // La base ya limita al alumno y a la familia a lo suyo; al personal le muestra todo, y aquí se queda con lo que es para él
            ->when($role === 'STUDENT', fn (Builder $q) => $q->where('a.audience', '<>', 'PARENTS'))
            ->when(! in_array($role, ['STUDENT', 'PARENT'], true), fn (Builder $q) => $q->whereNull('a.course_id')->whereIn('a.audience', $role === 'TEACHER' ? ['ALL', 'TEACHERS'] : ['ALL']))
            ->orderByDesc('a.publish_at')->limit(5)
            ->get(['a.id', 'a.title', 'a.body', 'a.publish_at', 'a.needs_ack', DB::raw('exists(select 1 from announcement_acks k where k.announcement_id = a.id and k.user_id = app.user_id()) as acked')])
            ->map(fn (stdClass $a): array => ['id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'at' => $a->publish_at, 'ack' => $a->needs_ack && $role === 'PARENT' && ! $a->acked])->all());
    }

    /** Cerró la ventana: no vuelve a salirle, en ningún equipo. No cuenta como que la familia confirmó. */
    public function close(string $id): void
    {
        abort_unless(DB::table('announcements')->where('id', $id)->where('popup', true)->exists(), 404);
        DB::table('announcement_closed')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'announcement_id' => $id, 'user_id' => $this->person->id()]);
    }

    /** La familia dice que lo leyó. */
    public function acknowledge(string $id): void
    {
        // La base solo le muestra los que son para ella
        abort_unless(DB::table('announcements')->where('id', $id)->where('needs_ack', true)->exists(), 404);
        DB::table('announcement_acks')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'announcement_id' => $id, 'user_id' => $this->person->id()]);
    }

    /** @return list<array{id: string, name: string, students: string}> las familias que todavía no confirman */
    public function missing(string $id): array
    {
        $families = $this->unconfirmed($id);
        $names = array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique([...array_keys($families), ...array_merge(...array_values($families))]))));
        $list = [];
        foreach ($families as $family => $students) {
            $list[] = ['id' => $family, 'name' => $names[$family] ?? '', 'students' => implode(', ', array_map(fn (string $s): string => $names[$s] ?? '', $students))];
        }

        return $list;
    }

    /** Una vez al día como mucho, aunque se pida más. */
    public function remind(string $id): void
    {
        $families = $this->unconfirmed($id);
        $title = (string) DB::table('announcements')->where('id', $id)->value('title');
        $this->notifier->send(array_keys($families), 'ANNOUNCEMENT', "Falta que confirmes: «{$title}»", 'La institución te pide que lo leas y toques «Enterado».', '/anuncios', SendAnnouncement::key($id).':'.now('America/Lima')->toDateString());
    }

    /** @return array<string, string> lo que se les lee en voz alta a los niños */
    public function spoken(): array
    {
        /** @var array<string, string> */
        return DB::table('announcements')->whereNotNull('spoken')->orderByDesc('publish_at')->limit(5)->pluck('spoken', 'id')->all();
    }

    /** @return array<string, list<string>> */
    private function unconfirmed(string $id): array
    {
        $a = DB::table('announcements')->where('id', $id)->first(['author_id', 'course_id', 'needs_ack']) ?? abort(404);
        abort_unless($a->author_id === $this->person->id() || $this->person->isAdministrator(), 403, 'Este anuncio lo escribió otra persona.');
        abort_unless($a->needs_ack, 404);

        return array_diff_key($this->recipients->families($a->course_id), array_flip(DB::table('announcement_acks')->where('announcement_id', $id)->pluck('user_id')->all()));
    }
}
