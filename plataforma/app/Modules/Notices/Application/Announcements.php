<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los de toda la institución los escribe el administrador; los de un curso, quien lo dicta o el administrador. */
final readonly class Announcements
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses) {}

    /** @return list<array<string, mixed>> los más nuevos primero */
    public function list(): array
    {
        $me = $this->person->id();
        $rows = DB::table('announcements as a')->leftJoin('courses as c', 'c.id', '=', 'a.course_id')
            // La base ya limita al alumno a lo suyo; a un docente le muestra todo, y aquí se queda con lo de sus cursos
            ->when($this->person->role() === 'TEACHER', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('a.author_id', $me)->orWhereIn('a.course_id', array_keys($this->courses->taught()))
                ->orWhere(fn (Builder $x) => $x->whereNull('a.course_id')->whereIn('a.audience', ['ALL', 'TEACHERS']))))
            ->where(fn (Builder $w) => $w->whereNull('a.expires_at')->orWhere('a.expires_at', '>', now()))
            ->orderByDesc('a.publish_at')->limit(50)->get(['a.id', 'a.title', 'a.body', 'a.audience', 'a.course_id', 'a.author_id', 'a.publish_at', 'a.expires_at', 'c.title as course']);
        $names = $this->context->elevate(fn () => DB::table('users')->whereIn('id', $rows->pluck('author_id')->unique()->all())->selectRaw("id, first_name || ' ' || last_name as name")->pluck('name', 'id'));

        return array_values($rows->map(fn (stdClass $a): array => [
            'id' => $a->id, 'title' => $a->title, 'body' => $a->body, 'audience' => $a->course_id === null ? $a->audience : 'COURSE', 'course' => $a->course, 'author' => $names[$a->author_id] ?? '', 'at' => $a->publish_at, 'until' => $a->expires_at,
            'mine' => $a->author_id === $me || $this->person->isAdministrator(),
        ])->all());
    }

    public function publish(string $title, string $body, string $audience, ?string $courseId, ?string $until, bool $email): void
    {
        $courseId === null ? abort_unless($this->person->isAdministrator(), 403, 'Elige uno de tus cursos.') : $this->courses->authorize($courseId);
        $id = (string) Str::uuid();
        DB::table('announcements')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'title' => $title, 'body' => $body, 'audience' => $courseId === null ? $audience : 'ALL', 'course_id' => $courseId,
            'author_id' => $this->person->id(), 'by_email' => $email, 'expires_at' => $until === null ? null : Carbon::parse($until)]);
        SendAnnouncement::dispatch((string) $this->context->tenantId(), $id)->afterCommit();
    }

    /** Lo retira también de los avisos de cada quien. Un correo que ya salió no se puede traer de vuelta. */
    public function remove(string $id): void
    {
        $row = DB::table('announcements')->where('id', $id)->first(['author_id']) ?? abort(404);
        abort_unless($row->author_id === $this->person->id() || $this->person->isAdministrator(), 403, 'Este anuncio lo escribió otra persona.');
        $this->context->elevate(fn () => DB::transaction(function () use ($id): void {
            DB::table('announcements')->where('id', $id)->delete();
            DB::table('notifications')->where('dedupe_key', SendAnnouncement::key($id))->delete();
        }));
    }
}
