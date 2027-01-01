<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Application\CopyContent;
use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\CourseDraft;
use App\Modules\Courses\Application\LinkPreview;
use App\Modules\Courses\Application\RepeatClass;
use App\Modules\Courses\Application\ShareMaterial;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Files\UnreadableFile;
use App\Shared\Files\WordReader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Secciones y elementos del borrador. Cada cambio devuelve el curso entero, para pintarlo de nuevo. */
final readonly class ContentController
{
    public function __construct(private CourseAccess $access, private CourseDraft $draft) {}

    public function addSection(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $this->draft->addSection($course, self::title($request));

        return $this->respond($course, 201);
    }

    public function updateSection(Request $request, string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        $this->draft->renameSection($section, self::title($request));

        return $this->respond($course);
    }

    public function setConditions(Request $request, string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        $request->validate(['conditions' => ['present', 'nullable', 'array']]);
        $this->draft->setConditions($section, $request->input('conditions'));

        return $this->respond($course);
    }

    /** Qué cuota abre el módulo, o que no tenga costo. Los montos se cambian solo en la venta. */
    public function setPayment(Request $request, string $section, CourseSales $sales, CourseDirectory $courses, AuditTrail $audit): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        $request->validate(['part' => ['required_unless:free,true,1', 'nullable', 'integer', 'between:0,11'], 'free' => ['required', 'boolean']], ['part.*' => 'Elige qué cuota lo abre.']);
        DB::transaction(function () use ($request, $course, $section, $sales, $audit): void {
            $sales->assign($course, $section, $request->integer('part'), $request->boolean('free'));
            $audit->note($request->boolean('free') ? 'sale.module_free' : 'sale.module_part', 'course', $course, ['name' => (string) DB::table('course_sections')->where('id', $section)->value('title'), 'part' => $request->integer('part') === 0 ? 'el pago inicial' : "la cuota {$request->integer('part')}"]);
        });
        // Un módulo que esperaba a que un pago lo abriera ya puede aparecer
        $courses->recheck($course);

        return $this->respond($course);
    }

    public function hideSection(Request $request, string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        $request->validate(['hidden' => ['required', 'boolean']]);
        $this->draft->hideSection($section, $request->boolean('hidden'));

        return $this->respond($course);
    }

    /** Un texto, enlaces, videos, archivos y grabaciones, todo junto. */
    public function share(Request $request, string $course, ShareMaterial $share): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate([
            'section_id' => ['required', 'uuid', Rule::exists('course_sections', 'id')->where('course_id', $course)],
            'publish' => ['required', 'boolean'],
            'items' => ['required', 'array', 'list', 'max:20'],
            'items.*' => ['array'],
            'items.*.type' => ['required', Rule::enum(ItemType::class)->only(ShareMaterial::TYPES)],
        ], ['section_id.*' => 'Elige un módulo de este curso.', 'items.required' => 'Escribe algo o adjunta un archivo.', 'items.max' => 'Comparte hasta 20 cosas a la vez.', 'items.*' => 'Eso no se puede compartir desde aquí.']);
        /** @var list<array<string, mixed>> $items */
        $items = $request->input('items');
        $shown = $share($course, $request->string('section_id')->value(), $items, $request->boolean('publish'));

        return new JsonResponse(['data' => $this->draft->show($course), 'shown' => $shown], 201);
    }

    /** Los temas con preguntas para practicar: los del curso primero, después los del banco general. */
    public function practiceTopics(string $course, PracticeBank $bank): JsonResponse
    {
        $this->access->authorize($course);
        $topics = collect($bank->topics([$course], all: true))->sortByDesc(fn (array $t): bool => $t['course_id'] !== null || $t['brought_by'] !== []);

        return new JsonResponse(['data' => $topics->map(fn (array $t): array => ['id' => $t['id'], 'unit' => $t['unit'], 'title' => $t['title'], 'path' => $t['path'], 'levels' => $t['levels']])->values()->all(), 'without_level' => $bank->withoutLevel([$course])]);
    }

    public function deleteSection(string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        DB::transaction(fn () => $this->draft->deleteSection($section));

        return $this->respond($course);
    }

    public function moveSection(Request $request, string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        if ($request->has('position')) {
            $request->validate(['position' => ['required', 'integer', 'between:0,1000']]);
            DB::transaction(fn () => $this->draft->placeSection($section, $request->integer('position')));
        } else {
            DB::transaction(fn () => $this->draft->moveSection($section, self::direction($request)));
        }

        return $this->respond($course);
    }

    public function copySection(string $section, CopyContent $copy): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        $copy->section($course, $section);

        return $this->respond($course, 201);
    }

    public function copyItem(string $item, CopyContent $copy): JsonResponse
    {
        $course = $this->courseOf('course_items', $item);
        $copy->item($course, $item);

        return $this->respond($course, 201);
    }

    /** Elementos de otro curso que también puede editar. */
    public function bring(Request $request, string $course, CopyContent $copy): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate([
            'from' => ['required', 'uuid', Rule::notIn([$course])],
            // Todo a un módulo, o cada cosa al suyo: sin módulo, a uno nuevo con ese título
            'section_id' => ['required_without:places', 'uuid', $here = Rule::exists('course_sections', 'id')->where('course_id', $course)],
            'items' => ['required_without:places', 'array', 'list', 'max:50'],
            'items.*' => ['uuid', 'distinct'],
            'places' => ['array', 'list', 'between:1,50'],
            'places.*.section_id' => ['nullable', 'uuid', $here],
            'places.*.title' => ['required_without:places.*.section_id', 'nullable', 'string', 'max:160'],
            'places.*.items' => ['required', 'array', 'list'],
            'places.*.items.*' => ['uuid', 'distinct'],
        ], ['from.*' => 'Elige otro curso.', 'section_id.*' => 'Elige un módulo de este curso.', 'items.max' => 'Trae hasta 50 cosas a la vez.', 'items.*' => 'Elige qué traer.',
            'places.*.section_id.*' => 'Elige un módulo de este curso.', 'places.*.title.*' => 'Escribe el nombre del módulo, de hasta 160 letras.', 'places.*.items.*' => 'Elige qué traer.', 'places.*' => 'Elige qué traer.']);
        $from = $request->string('from')->value();
        $this->access->authorize($from);
        /** @var list<array{section_id: string|null, title: string, items: list<string>}> $places */
        $places = array_map(fn (array $p): array => ['section_id' => $p['section_id'] ?? null, 'title' => (string) ($p['title'] ?? ''), 'items' => $p['items']],
            $request->input('places') ?? [$request->only(['section_id', 'items'])]);
        if (count(array_merge([], ...array_column($places, 'items'))) > 50) {
            throw ValidationException::withMessages(['items' => 'Trae hasta 50 cosas a la vez.']);
        }
        $copy->bring($from, $course, $places);

        return $this->respond($course, 201);
    }

    public function addItem(Request $request, string $course, RepeatClass $repeat): JsonResponse
    {
        $this->access->authorize($course);
        if ($request->filled('repeat')) {
            // Un título vacío se explica aquí: numerado, dejaría de estar vacío
            $request->validate(['title' => ['required', 'string', 'max:160']], ['title.*' => 'Escribe un título, de hasta 160 letras.']);
            $repeat($course, $request->all());
        } else {
            DB::transaction(fn () => $this->draft->saveItem($course, null, $request->all()));
        }

        return $this->respond($course, 201);
    }

    /** Los capítulos de un Word, para revisarlos en el formulario del libro. No guarda nada. */
    public function readWord(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['file' => ['required', 'file', 'max:20480', 'extensions:docx']], ['file.*' => 'Sube un Word (.docx) de hasta 20 MB.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        try {
            $read = WordReader::chapters($file->getPathname(), Str::limit(pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME), 150));
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }

        return new JsonResponse(['data' => $read]);
    }

    /** Cómo se presenta el sitio de un enlace. Null si no lo dice: el enlace sirve igual. */
    public function previewLink(Request $request, string $course, LinkPreview $preview): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['url' => ['required', 'string', 'max:500', 'url:https']], ['url.*' => 'Escribe una dirección completa que empiece con https://']);

        return new JsonResponse(['data' => $preview->of($request->string('url')->value())]);
    }

    public function updateItem(Request $request, string $item): JsonResponse
    {
        $course = $this->courseOf('course_items', $item);
        DB::transaction(fn () => $this->draft->saveItem($course, $item, $request->all()));

        return $this->respond($course);
    }

    public function deleteItem(string $item): JsonResponse
    {
        $course = $this->courseOf('course_items', $item);
        DB::transaction(fn () => $this->draft->deleteItem($item));

        return $this->respond($course);
    }

    public function moveItem(Request $request, string $item): JsonResponse
    {
        $course = $this->courseOf('course_items', $item);
        if ($request->has('section_id')) {
            $request->validate([
                'section_id' => ['required', 'uuid', Rule::exists('course_sections', 'id')->where('course_id', $course)],
                'position' => ['required', 'integer', 'between:0,1000'],
            ]);
            DB::transaction(fn () => $this->draft->placeItem($item, $request->string('section_id')->value(), $request->integer('position')));
        } else {
            DB::transaction(fn () => $this->draft->moveItem($item, self::direction($request)));
        }

        return $this->respond($course);
    }

    private function courseOf(string $table, string $id): string
    {
        $course = DB::table($table)->where('id', $id)->value('course_id');
        abort_if($course === null, 404);
        $this->access->authorize($course);

        return $course;
    }

    private function respond(string $course, int $status = 200): JsonResponse
    {
        return new JsonResponse(['data' => $this->draft->show($course)], $status);
    }

    private static function title(Request $request): string
    {
        $request->validate(['title' => ['required', 'string', 'max:160']], ['title.*' => 'Escribe el nombre del módulo, de hasta 160 letras.']);

        return $request->string('title')->squish()->value();
    }

    private static function direction(Request $request): int
    {
        $request->validate(['direction' => ['required', 'in:up,down']]);

        return $request->string('direction')->value() === 'up' ? -1 : 1;
    }
}
