<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Los avisos emergentes: promoción encima de cualquier pantalla. No son anuncios: no confirman lectura, no dejan registro y
 * lo ya visto lo recuerda el navegador. Quien no administra recibe solo los suyos, sin saber a quién iban dirigidos.
 */
final readonly class Popups
{
    /** Las pantallas donde puede salir. Vacío: en todas. */
    public const array PAGES = ['WEB', 'LOGIN', 'HOME', 'COURSES', 'COURSE', 'CATALOG'];

    /** Lo único que ve quien no ingresó. */
    public const array OUTSIDE = ['WEB', 'LOGIN'];

    public function __construct(private TenantContext $context, private CurrentPerson $person, private AuditTrail $audit, private CourseDirectory $courses, private CourseCategories $categories, private ChildClassrooms $classrooms, private Guardianship $families, private OwnFields $own) {}

    /** @return array<string, mixed> todos, con lo que hace falta para armar uno */
    public function all(): array
    {
        $rows = DB::table('popups')->orderByDesc('priority')->orderByDesc('created_at')->limit(200)->get(['*', DB::raw('starts_at > now() as waits'), DB::raw('ends_at <= now() as ended')]);

        return ['total' => DB::table('popups')->count(), 'data' => array_values($rows->map(fn (stdClass $p): array => [...self::told($p), 'from' => $p->starts_at, 'priority' => $p->priority, 'audience' => $p->audience, 'category_id' => $p->category_id, 'interest' => $p->interest, 'target_course_id' => $p->target_course_id, 'target_in' => $p->target_in,
            'state' => match (true) {
                ! $p->is_on => 'OFF', (bool) $p->ended => 'ENDED', (bool) $p->waits => 'WAITS', default => 'ON'
            }])->all()), 'most' => self::most(), 'options' => $this->options()];
    }

    /** @return array{courses: list<object>, categories: list<array{id: string, name: string}>, interest: array{name: string, choices: list<string>}|null} a quiénes se puede dirigir */
    public function options(): array
    {
        $interest = $this->own->recommending('PERSON');

        return ['courses' => array_values(DB::table('courses')->where('status', '<>', 'ARCHIVED')->orderBy('title')->get(['id', 'title'])->all()),
            'categories' => array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['path']], $this->categories->all()),
            'interest' => $interest === null ? null : ['name' => $interest['name'], 'choices' => $interest['choices']]];
    }

    /** @param array<string, mixed> $row ya revisado */
    public function save(?string $id, array $row): void
    {
        DB::transaction(function () use ($id, $row): void {
            $key = $id ?? (string) Str::uuid7();
            if ($id === null) {
                DB::table('popups')->insert([...$row, 'id' => $key, 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()]);
            } else {
                abort_if(DB::table('popups')->where('id', $id)->update($row) === 0, 404);
            }
            $this->audit->note('announcement.popup_saved', 'announcement', $key, ['name' => $row['title']]);
        });
    }

    public function turn(string $id, bool $on): void
    {
        $title = DB::table('popups')->where('id', $id)->value('title') ?? abort(404);
        DB::table('popups')->where('id', $id)->update(['is_on' => $on]);
        $this->audit->note('announcement.popup_saved', 'announcement', $id, ['name' => $title]);
    }

    public function remove(string $id): void
    {
        $title = DB::table('popups')->where('id', $id)->value('title') ?? abort(404);
        DB::table('popups')->where('id', $id)->delete();
        $this->audit->note('announcement.popup_removed', 'announcement', $id, ['name' => $title]);
    }

    public function limit(int $most): void
    {
        DB::table('tenant_settings')->update(['popups_most' => $most]);
    }

    /** @return array{data: list<array<string, mixed>>, most: int} los que pueden salirle a quien ingresó, el más importante primero */
    public function mine(): array
    {
        $me = $this->person->id();
        $role = $this->person->role();
        // En kinder solo los ve el adulto; y a nadie se le interrumpe un examen o una partida
        if ($role === 'STUDENT' && ($this->classrooms->children([$me]) !== [] || $this->isBusy($me))) {
            return ['data' => [], 'most' => self::most()];
        }
        /** @var list<string> $about de quién se miran los cursos y los intereses: el alumno o, para su familia, sus hijos */
        $about = match ($role) {
            'STUDENT' => [$me], 'PARENT' => array_column($this->families->children(), 'id'), default => []
        };
        $inside = match ($role) {
            'STUDENT' => $this->courses->attended($me), 'TEACHER' => $this->courses->taught(), default => []
        };

        return $this->context->elevate(fn (): array => ['data' => array_values($this->current(['ALL', 'SIGNED'])
            ->filter(fn (stdClass $p): bool => ($p->course_id === null || $role === 'COORDINATOR' || isset($inside[$p->course_id])) && $this->reaches($p, $me, $about))
            ->map(self::told(...))->all()), 'most' => self::most()]);
    }

    /** @return array{data: list<array<string, mixed>>, most: int} los de la página pública y el ingreso, para quien no ingresó */
    public function outside(): array
    {
        return $this->context->elevate(fn (): array => ['data' => array_values($this->forVisitors()->map(fn (stdClass $p): array => array_diff_key(self::told($p), ['course_id' => 0]))->all()), 'most' => self::most()]);
    }

    /** ¿Algún aviso que hoy ve un visitante muestra este archivo? */
    public function showsOutside(string $file): bool
    {
        return $this->context->elevate(fn (): bool => $this->forVisitors()->contains(fn (stdClass $p): bool => $p->image_id === $file || Marks::shows((string) $p->body, $file)));
    }

    /** @return Collection<int, stdClass> */
    private function forVisitors(): Collection
    {
        return $this->current(['ALL', 'VISITORS'])->filter(fn (stdClass $p): bool => self::pages($p) === [] || array_intersect(self::pages($p), self::OUTSIDE) !== []);
    }

    /**
     * @param  list<string>  $audiences
     * @return Collection<int, stdClass>
     */
    private function current(array $audiences): Collection
    {
        return DB::table('popups')->where('is_on', true)->whereIn('audience', $audiences)
            ->where(fn (Builder $q) => $q->whereNull('starts_at')->orWhereRaw('starts_at <= now()'))->where(fn (Builder $q) => $q->whereNull('ends_at')->orWhereRaw('ends_at > now()'))
            ->orderByDesc('priority')->orderByDesc('created_at')->limit(100)->get();
    }

    /**
     * Si combina varias condiciones, las cumple todas la misma persona.
     *
     * @param  list<string>  $about
     */
    private function reaches(stdClass $p, string $me, array $about): bool
    {
        if ($p->category_id === null && $p->interest === null && $p->target_course_id === null) {
            return true;
        }
        $left = $about;
        if ($p->category_id !== null) {
            $left = array_intersect($left, $this->categories->students($p->category_id));
        }
        if ($p->target_course_id !== null) {
            $students = $this->courses->students($p->target_course_id);
            $left = $p->target_in ? array_intersect($left, $students) : array_diff($left, $students);
        }
        if ($p->interest !== null && $left !== []) {
            $field = $this->own->recommending('PERSON')['id'] ?? null;
            $chosen = $field === null ? [] : $this->own->of('PERSON', [...$left, $me]);
            // Lo que eligió la familia vale por sus hijos
            $left = array_filter($left, fn (string $who): bool => in_array($p->interest, [$chosen[$who][$field] ?? null, $chosen[$me][$field] ?? null], true));
        }

        return $left !== [];
    }

    /** Tiene un examen con reloj a medias, o está dentro de una partida en vivo. */
    private function isBusy(string $me): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('submissions')->where('user_id', $me)->whereIn('status', ['IN_PROGRESS', 'GRACE'])->where('expires_at', '>', now())->exists()
            || DB::table('live_game_players as p')->join('live_games as g', 'g.id', '=', 'p.game_id')->where('p.user_id', $me)->where('g.status', '<>', 'FINISHED')->exists()
            // Una programada que dejó a medias no espera a que alguien la cierre
            || DB::table('game_runs')->where('user_id', $me)->where('status', 'PLAYING')->where('closes_ms', '>', now()->subMinutes(10)->getTimestampMs())->exists());
    }

    private static function most(): int
    {
        $most = DB::table('tenant_settings')->value('popups_most');

        return is_int($most) ? $most : 3;
    }

    /** @return list<string> */
    private static function pages(stdClass $p): array
    {
        /** @var list<string> */
        return json_decode($p->pages_json, true, flags: JSON_THROW_ON_ERROR);
    }

    /** @return array<string, mixed> lo que hace falta para mostrarlo, sin decir a quién va */
    private static function told(stdClass $p): array
    {
        return ['id' => $p->id, 'title' => $p->title, 'kind' => $p->kind, 'body' => $p->body, 'image' => $p->image_id, 'image_alt' => $p->image_alt, 'image_to' => $p->image_to, 'video' => $p->video_url,
            'goes_to' => $p->goes_to, 'goes_text' => $p->goes_text, 'new_tab' => $p->new_tab, 'position' => $p->position, 'size' => $p->size, 'style' => $p->style, 'backdrop' => $p->backdrop, 'queue' => $p->queue,
            'trigger' => $p->trigger_on, 'trigger_at' => $p->trigger_at, 'frequency' => $p->frequency, 'every_days' => $p->every_days, 'until' => $p->ends_at, 'pages' => self::pages($p), 'course_id' => $p->course_id];
    }
}
