<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\CopyCourse;
use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\CourseCards;
use App\Modules\Courses\Application\CourseDraft;
use App\Modules\Courses\Application\CourseSetup;
use App\Modules\Courses\Application\Levels;
use App\Modules\Courses\Application\PublishCourse;
use App\Modules\Courses\Application\StaffChoice;
use App\Modules\Courses\Application\WriteCourse;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Files\ListSheet;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Para docentes y administradores. */
final readonly class CourseController
{
    /** Lo que se filtra en la lista de cursos. */
    private const array ONLY = ['state' => ['nullable', 'in:OPEN,ACTIVE,DRAFT,OVER,WEB'], 'category' => ['nullable', 'string', 'max:60']];

    /** Obligatorio en el formulario. Quien crea cursos sin mostrar uno, como la creación con IA, no lo manda: se pide después en sus ajustes. */
    private const array CODE = ['short_name' => ['sometimes', 'required', 'string', 'max:30']];

    private const array CODE_TEXTS = ['short_name.required' => 'Escribe el código del curso.', 'short_name.*' => 'El código del curso admite hasta 30 letras.'];

    public function __construct(private CourseAccess $access, private CourseDraft $draft, private AuditTrail $audit) {}

    /** El administrador ve todos; el docente, los que dicta. */
    public function index(Request $request, CourseCards $cards, CourseSetup $setup): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'templates' => ['boolean'], 'except' => ['uuid'], 'limit' => ['integer', 'between:1,200'], 'templates_first' => ['boolean'], 'page' => ['integer', 'between:1,100000'], ...self::ONLY]);
        $person = $this->access->person();
        $teacher = $person->isAdministrator() ? null : $person->id();
        $areas = $setup->categories();

        return new JsonResponse([...$cards->of($request->string('q')->squish()->value(), $teacher,
            $request->boolean('templates'), $request->string('except')->value() ?: null, $request->integer('limit', 200), $request->boolean('templates_first'), self::only($request), $request->integer('page', 1)), 'any' => $cards->any($teacher), 'categories' => array_column($areas, 'name'), 'areas' => $areas]);
    }

    /** Los de la lista, con sus mismos filtros, en un Excel. */
    public function sheet(Request $request, CourseCards $cards): BinaryFileResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'templates' => ['boolean'], ...self::ONLY]);
        $person = $this->access->person();
        $text = $request->string('q')->squish()->value();
        $only = self::only($request);
        $of = fn (int $page): array => $cards->of($text, $person->isAdministrator() ? null : $person->id(), $request->boolean('templates'), only: $only, page: $page);
        $first = $of(1);
        $about = array_filter(['Búsqueda' => $text, 'Categoría' => $only['category'], 'Estado' => $request->boolean('templates') ? 'Cursos patrón' : (['OPEN' => 'Activos y ocultos', 'ACTIVE' => 'Activos', 'DRAFT' => 'Ocultos', 'OVER' => 'Terminados', 'WEB' => 'En la página pública'][$only['state']] ?? ''), 'Cursos' => (string) $first['total']], fn (string $said): bool => $said !== '');
        $lines = function () use ($first, $of): Generator {
            for ($page = 1, $rows = $first['data']; $rows !== []; $rows = $of(++$page)['data']) {
                foreach ($rows as $c) {
                    /** @var array{title: string, short_name: string|null, category: string|null, state: string, archived: bool, teachers: list<string>, starts_on: string|null, ends_on: string|null, students: int, sections: int, items: int, progress: int|null, is_template: bool, is_public: bool} $c */
                    yield [$c['title'], $c['short_name'], $c['category'], $c['archived'] ? 'Archivado' : ['ACTIVE' => 'Visible', 'DRAFT' => 'Oculto', 'OVER' => 'Terminado'][$c['state']] ?? '', implode(', ', $c['teachers']), $c['starts_on'], $c['ends_on'], $c['students'], $c['sections'], $c['items'], $c['progress'],
                        $c['is_public'] ? 'Sí' : 'No', $c['is_template'] ? 'Sí' : 'No'];
                }
            }
        };

        return ListSheet::download('cursos.xlsx', 'Cursos', array_map(fn (string $name, string $said): array => [$name, $said], array_keys($about), array_values($about)),
            ['Curso', 'Código', 'Categoría', 'Estado', 'Docentes', 'Empieza', 'Termina', 'Alumnos', 'Módulos', 'Actividades', 'Avance del grupo (%)', 'En la página pública', 'Patrón'], $lines());
    }

    /** @return array{state: string, category: string} */
    private static function only(Request $request): array
    {
        return ['state' => $request->string('state')->value(), 'category' => $request->string('category')->value()];
    }

    /** Si un código ya lo usa otro curso y, de ser así, uno parecido que esté libre. Para avisar mientras se escribe. */
    public function code(Request $request, CourseSetup $setup): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:30'], 'except' => ['uuid']]);

        return new JsonResponse(['data' => $setup->code($request->string('code')->squish()->value(), $request->string('except')->value() ?: null)]);
    }

    /** Los aspectos que tiene puesto algún curso de la institución, para comparar solo esos. */
    public function looks(Levels $levels): JsonResponse
    {
        return new JsonResponse(['data' => $levels->used()]);
    }

    public function store(Request $request, WriteCourse $write, PublishCourse $publish): JsonResponse
    {
        $request->validate(['visible' => ['boolean'], ...self::CODE], self::CODE_TEXTS);
        // En el código, «section»; en pantalla, siempre «módulo». Unidad, sección y módulo son lo mismo
        $id = DB::transaction(function () use ($request, $write, $publish): string {
            $id = $write->create($this->sent($request), ['Módulo 1'])['id'];
            $this->showIfAsked($request, $id, $publish);

            return $id;
        });

        return new JsonResponse(['data' => $this->draft->show($id)], 201);
    }

    /** Qué formas de matrícula permite la institución, y qué cursos siguen con una que ya no. */
    public function ways(CourseSetup $setup): JsonResponse
    {
        return new JsonResponse(['data' => $setup->waysSetup()]);
    }

    public function allowWays(Request $request, CourseSetup $setup): JsonResponse
    {
        $request->validate(['ways' => ['present', 'array', 'list'], 'ways.*' => ['in:SELF,KEY', 'distinct'], 'self_first' => ['required', 'boolean']]);
        /** @var list<string> $ways */
        $ways = $request->array('ways');
        $setup->allowWays($ways, $request->boolean('self_first'));
        $this->audit->note('institution.enroll_ways', 'institution', (string) DB::table('tenants')->value('id'));

        return $this->ways($setup);
    }

    /** Empezar desde otro curso. */
    public function copy(Request $request, string $course, CopyCourse $copy, CourseSetup $setup, PublishCourse $publish): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['title' => ['required', 'string', 'max:160'], 'starts_on' => ['nullable', 'date_format:Y-m-d'], 'visible' => ['boolean'], ...self::CODE], ['title.*' => 'Escribe el nombre del curso, de hasta 160 letras.', 'starts_on.*' => 'Elige una fecha.', ...self::CODE_TEXTS]);
        $id = DB::transaction(function () use ($request, $course, $copy, $setup, $publish): string {
            $id = $copy($course, $request->string('title')->squish()->value(), $request->string('starts_on')->value() ?: null, teaches: ! $this->access->person()->isAdministrator());
            // El del original no se copia: es único
            $own = array_filter(array_intersect_key($this->sent($request), ['short_name' => 0, 'is_public' => 0]));
            $own === [] || $setup->save($id, $own);
            $this->showIfAsked($request, $id, $publish);

            return $id;
        });

        return new JsonResponse(['data' => $this->draft->show($id)], 201);
    }

    /** Sale de la lista de activos y del catálogo. Sus alumnos conservan lo que ya podían ver. */
    public function archive(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['archived' => ['required', 'boolean']]);
        $archived = $request->boolean('archived');
        DB::transaction(function () use ($course, $archived): void {
            DB::table('courses')->where('id', $course)->update($archived ? ['status' => 'ARCHIVED', 'publish_at' => null, 'publish_by' => null]
                : ['status' => DB::raw("case when published_version_id is null then 'DRAFT' else 'PUBLISHED' end")]);
            $this->audit->note($archived ? 'course.archived' : 'course.restored', 'course', $course);
        });

        return new JsonResponse(null, 204);
    }

    /** Con sus matrículas, entregas y notas. Lo que se vendió o dio certificados no se elimina: se archiva. */
    public function destroy(string $course): JsonResponse
    {
        $this->access->authorize($course);
        DB::transaction(function () use ($course): void {
            $title = DB::table('courses')->where('id', $course)->value('title');
            $students = DB::table('enrollments')->where('course_id', $course)->where('status', 'ACTIVE')->count();
            try {
                DB::select('select app.delete_course(?)', [$course]);
            } catch (QueryException $e) {
                throw match (true) {
                    str_contains($e->getMessage(), 'COURSE_CERTIFIED') => ValidationException::withMessages(['course' => 'Este curso ya dio certificados, y quien los tiene debe poder comprobarlos. Archívalo.']),
                    str_contains($e->getMessage(), 'COURSE_SOLD') => ValidationException::withMessages(['course' => 'Este curso tiene ventas registradas. Archívalo para que no aparezca más.']),
                    default => $e,
                };
            }
            $this->audit->note('course.deleted', 'course', $course, ['title' => $title, 'students' => $students]);
        });

        return new JsonResponse(null, 204);
    }

    public function schedule(Request $request, string $course, CourseSetup $setup): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['at' => ['present', 'nullable', 'date']], ['at.*' => 'Elige una fecha y hora.']);
        $setup->schedule($course, $request->string('at')->value() ?: null);

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    public function show(string $course, StudentDirectory $people): JsonResponse
    {
        $this->access->authorize($course);
        /** @var list<string> $teachers */
        $teachers = DB::table('course_teachers')->where('course_id', $course)->pluck('user_id')->all();

        return new JsonResponse(['data' => [
            ...$this->draft->show($course),
            'teachers' => collect($people->describe($teachers))->map(fn (array $p, string $id): array => ['id' => $id, ...$p])->values()->all(),
            'my_role' => $this->access->person()->isAdministrator() ? null : $this->access->roleIn($course)?->value,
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

    public function update(Request $request, string $course, CourseSetup $setup): JsonResponse
    {
        $this->access->authorize($course);
        $setup->save($course, $this->sent($request));

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    public function cover(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['cover' => ['present', 'nullable', 'array']]);
        $this->draft->setCover($course, $request->input('cover'));

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    /** «Visible para los estudiantes». */
    public function visible(Request $request, string $course, CourseSetup $setup, PublishCourse $publish): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['visible' => ['required', 'boolean']]);
        $request->boolean('visible') ? $publish($course) : $setup->hide($course);

        return new JsonResponse(['data' => $this->draft->show($course)]);
    }

    /** Muestra ya lo que dejó quien edita y no puede mostrarlo, o lo que se corrigió fuera del curso. */
    public function publish(string $course, PublishCourse $publish): JsonResponse
    {
        $this->access->authorize($course);

        return new JsonResponse(['data' => $publish($course)]);
    }

    /** @return array<string, mixed> lo que llegó; sacarlo a la página pública es de quien puede mostrar cursos */
    private function sent(Request $request): array
    {
        return $this->access->person()->may('courses.publish') ? $request->all() : $request->except(['is_public', 'is_featured']);
    }

    /** Quien no puede mostrar cursos los crea ocultos. */
    private function showIfAsked(Request $request, string $courseId, PublishCourse $publish): void
    {
        $request->boolean('visible') && $this->access->person()->may('courses.publish') && $publish($courseId);
    }

    /** Solo el administrador elige a los docentes: nadie se agrega solo a un curso ajeno. */
    public function teachers(Request $request, string $course, StudentDirectory $people, StaffChoice $choice): JsonResponse
    {
        abort_unless($this->access->person()->isAdministrator(), 403);
        abort_unless(DB::table('courses')->where('id', $course)->exists(), 404);
        $request->validate(['teacher_ids' => ['present', 'array', 'max:20'], 'teacher_ids.*' => ['string']]);
        /** @var list<string> $wanted */
        $wanted = $request->input('teacher_ids');
        if (($problem = $choice->problem($course, $wanted)) !== null) {
            return new JsonResponse($problem, 422);
        }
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
        if ($role === 'TEACHER' && $this->access->person()->isAdministrator()) {
            // Quien todavía solo estudia también aparece: al elegirlo se ofrece darle el rol
            $staff = array_column($found, 'id');
            $found = [...$found, ...array_map(fn (array $p): array => [...$p, 'needs_role' => true], array_values(array_filter($people->search($text), fn (array $p): bool => ! in_array($p['id'], $staff, true))))];
        }

        // Se traen hasta 20 de cada rol: si hay más, se dice cuántos
        $more = array_sum(array_map(fn (string $r): int => max(0, $people->countFound($text, $r) - 20), $role === 'TEACHER' ? ['TEACHER', 'COORDINATOR'] : ['STUDENT']));

        return new JsonResponse(['data' => $found, 'total' => count($found) + $more]);
    }

    /** El docente revisa un archivo de su borrador. */
    public function fileLink(string $course, string $file, FileCatalog $files): JsonResponse
    {
        $this->access->authorize($course);
        $inDraft = DB::table('course_resources')->where('course_id', $course)->where('file_id', $file)->exists()
            || DB::table('resource_files')->join('course_resources as r', 'r.id', '=', 'resource_files.resource_id')
                ->where('r.course_id', $course)->where('resource_files.file_id', $file)->exists();
        $video = ! $inDraft && DB::table('course_activities')->where('course_id', $course)->where('type', 'VIDEO')->where('settings_json->file_id', $file)->exists();
        abort_unless($inDraft || $video, 404);

        $me = $this->access->person()->id();

        return new JsonResponse(['data' => $video ? ['url' => $files->pictureLink($file, $me)] : ['url' => $files->temporaryLink($file, $me), 'view' => $files->viewLink($file, $me)]]);
    }
}
