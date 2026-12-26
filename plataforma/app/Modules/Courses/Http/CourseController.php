<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\CourseDraft;
use App\Modules\Courses\Application\PublishCourse;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Shared\Tenancy\Level;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Para docentes y administradores. */
final readonly class CourseController
{
    public function __construct(private CourseAccess $access, private CourseDraft $draft) {}

    /** El administrador ve todos; el docente, los que dicta. */
    public function index(Request $request, Scenes $scenes): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100']]);
        $person = $this->access->person();
        $like = '%'.addcslashes($request->string('q')->squish()->value(), '%_\\').'%';

        $courses = DB::table('courses')
            ->when(! $person->isAdministrator(), fn (Builder $q) => $q->whereExists(fn (Builder $t) => $t->from('course_teachers')
                ->whereColumn('course_teachers.course_id', 'courses.id')->where('course_teachers.user_id', $person->id())))
            ->whereLike('courses.title', $like)
            ->leftJoin('course_versions as v', 'v.id', '=', 'courses.published_version_id')
            ->orderBy('courses.title')->limit(200)
            ->get(['courses.id', 'courses.title', 'courses.summary', 'courses.level', 'courses.cover', 'courses.draft_changed_at', 'v.published_at',
                DB::raw("(select count(*) from enrollments e where e.course_id = courses.id and e.status = 'ACTIVE') as students")]);

        $covers = $scenes->linked($courses->whereNotNull('cover')->mapWithKeys(fn (object $c): array => [(string) $c->id => (array) json_decode($c->cover, true)])->all());

        return new JsonResponse(['data' => $courses->map(fn (object $c): array => [
            'id' => $c->id, 'cover' => $covers[$c->id] ?? null, 'title' => $c->title, 'summary' => $c->summary, 'level' => $c->level, 'students' => (int) $c->students,
            'published' => $c->published_at !== null, 'has_changes' => $c->published_at === null || $c->draft_changed_at > $c->published_at,
        ])->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = self::settings($request);
        $id = (string) Str::uuid7();

        DB::transaction(function () use ($id, $data): void {
            $tenant = DB::table('tenants')->value('id');
            DB::table('courses')->insert([...$data, 'id' => $id, 'tenant_id' => $tenant, 'created_by' => $this->access->person()->id()]);
            // Quien lo crea lo dicta, salvo que sea el administrador: él elige a los docentes después
            if (! $this->access->person()->isAdministrator()) {
                DB::table('course_teachers')->insert(['tenant_id' => $tenant, 'course_id' => $id, 'user_id' => $this->access->person()->id()]);
            }
            $this->draft->addSection($id, 'Unidad 1');
        });

        return new JsonResponse(['data' => $this->draft->show($id)], 201);
    }

    public function show(string $course, StudentDirectory $people): JsonResponse
    {
        $this->access->authorize($course);
        /** @var list<string> $teachers */
        $teachers = DB::table('course_teachers')->where('course_id', $course)->pluck('user_id')->all();

        return new JsonResponse(['data' => [
            ...$this->draft->show($course),
            'teachers' => collect($people->describe($teachers))->map(fn (array $p, string $id): array => ['id' => $id, ...$p])->values()->all(),
            'can_choose_teachers' => $this->access->person()->isAdministrator(),
            'frequent' => $this->frequent(),
        ]]);
    }

    /** @return list<string> lo que más usa quien pregunta, en los cursos que dicta; el administrador, en todos */
    private function frequent(): array
    {
        $person = $this->access->person();

        /** @var list<string> */
        return DB::table('course_items as i')
            ->when(! $person->isAdministrator(), fn (Builder $q) => $q->whereExists(fn (Builder $t) => $t->from('course_teachers')
                ->whereColumn('course_teachers.course_id', 'i.course_id')->where('course_teachers.user_id', $person->id())))
            ->groupBy('i.type')->orderByRaw('count(*) desc, i.type')->limit(8)->pluck('i.type')->all();
    }

    public function update(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $this->draft->updateSettings($course, self::settings($request));

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    public function cover(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['cover' => ['present', 'nullable', 'array']]);
        $this->draft->setCover($course, $request->input('cover'));

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    public function publish(string $course, PublishCourse $publish): JsonResponse
    {
        $this->access->authorize($course);
        $number = $publish($course);

        return new JsonResponse(['data' => ['version' => $number]]);
    }

    /** Solo el administrador elige a los docentes: nadie se agrega solo a un curso ajeno. */
    public function teachers(Request $request, string $course, StudentDirectory $people): JsonResponse
    {
        abort_unless($this->access->person()->isAdministrator(), 403);
        abort_unless(DB::table('courses')->where('id', $course)->exists(), 404);
        $request->validate(['teacher_ids' => ['present', 'array', 'max:20'], 'teacher_ids.*' => ['string']]);
        /** @var list<string> $wanted */
        $wanted = $request->input('teacher_ids');
        $ids = [...$people->only($wanted, 'TEACHER'), ...$people->only($wanted, 'COORDINATOR')];

        DB::transaction(function () use ($course, $ids): void {
            DB::table('course_teachers')->where('course_id', $course)->whereNotIn('user_id', $ids)->delete();
            $tenant = DB::table('tenants')->value('id');
            DB::table('course_teachers')->insertOrIgnore(array_map(fn (string $id): array => ['tenant_id' => $tenant, 'course_id' => $course, 'user_id' => $id], $ids));
        });

        return new JsonResponse(null, 204);
    }

    /** Para elegir docentes o alumnos por nombre. */
    public function people(Request $request, StudentDirectory $people): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'role' => ['required', 'in:STUDENT,TEACHER']]);
        $role = $request->string('role')->value();
        $text = $request->string('q')->squish()->value();
        $found = $role === 'TEACHER' ? [...$people->search($text, 'TEACHER'), ...$people->search($text, 'COORDINATOR')] : $people->search($text);

        return new JsonResponse(['data' => $found]);
    }

    /** El docente revisa un archivo de su borrador. */
    public function fileLink(string $course, string $file, FileCatalog $files): JsonResponse
    {
        $this->access->authorize($course);
        $inDraft = DB::table('course_resources')->where('course_id', $course)->where('file_id', $file)->exists()
            || DB::table('resource_files')->join('course_resources as r', 'r.id', '=', 'resource_files.resource_id')
                ->where('r.course_id', $course)->where('resource_files.file_id', $file)->exists();
        abort_unless($inDraft, 404);

        return new JsonResponse(['data' => ['url' => $files->temporaryLink($file, $this->access->person()->id())]]);
    }

    /** @return array{title: string, summary: string|null, sequential: bool, level: string|null, drawing: string|null, world: int|null} */
    private static function settings(Request $request): array
    {
        $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'summary' => ['nullable', 'string', 'max:4000'],
            'sequential' => ['boolean'],
            'level' => ['nullable', Rule::enum(Level::class)],
            'drawing' => ['nullable', 'string', 'max:40', 'regex:/^[a-z][a-z-]*$/D'],
            'world' => ['nullable', 'integer', 'between:1,5'],
        ], ['level.*' => 'Elige un nivel.', 'drawing.*' => 'Elige un dibujo.', 'world.*' => 'Elige un color.', 'title.*' => 'Escribe el nombre del curso, de hasta 160 letras.', 'summary.*' => 'La descripción admite hasta 400 letras.']);

        return [
            'title' => $request->string('title')->squish()->value(),
            'summary' => $request->string('summary')->trim()->value() ?: null,
            'sequential' => $request->boolean('sequential'),
            'level' => $request->string('level')->value() ?: null,
            'drawing' => $request->string('drawing')->value() ?: null,
            'world' => $request->integer('world') ?: null,
        ];
    }
}
