<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\CourseDraft;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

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

    public function deleteSection(string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        DB::transaction(fn () => $this->draft->deleteSection($section));

        return $this->respond($course);
    }

    public function moveSection(Request $request, string $section): JsonResponse
    {
        $course = $this->courseOf('course_sections', $section);
        DB::transaction(fn () => $this->draft->moveSection($section, self::direction($request)));

        return $this->respond($course);
    }

    public function addItem(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        DB::transaction(fn () => $this->draft->saveItem($course, null, $request->all()));

        return $this->respond($course, 201);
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
        DB::transaction(fn () => $this->draft->moveItem($item, self::direction($request)));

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
        $request->validate(['title' => ['required', 'string', 'max:160']], ['title.*' => 'Escribe el nombre de la sección, de hasta 160 letras.']);

        return $request->string('title')->squish()->value();
    }

    private static function direction(Request $request): int
    {
        $request->validate(['direction' => ['required', 'in:up,down']]);

        return $request->string('direction')->value() === 'up' ? -1 : 1;
    }
}
