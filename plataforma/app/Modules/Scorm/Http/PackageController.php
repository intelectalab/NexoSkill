<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Scorm\Application\Packages;
use App\Modules\Scorm\Application\Player;
use App\Modules\Scorm\Application\ReadResults;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** Lo que hace quien arma el curso. */
final readonly class PackageController
{
    public function __construct(private CourseDirectory $courses, private Packages $packages) {}

    public function receive(Request $request, string $course): JsonResponse
    {
        $this->courses->authorize($course);
        abort_unless(Packages::offered(), 404);
        $request->validate(['upload' => ['required', 'uuid'], 'offset' => ['required', 'integer', 'min:0'], 'size' => ['required', 'integer', 'min:1'], 'file' => ['required', 'file', 'max:10240']],
            ['*' => 'No se pudo subir. Vuelve a intentar.']);
        $part = $request->file('file');
        assert($part instanceof UploadedFile);

        return new JsonResponse(['data' => ['received' => $this->packages->receive($request->string('upload')->value(), $request->integer('offset'), $request->integer('size'), $part)]]);
    }

    public function store(Request $request, string $course): JsonResponse
    {
        $this->courses->authorize($course);
        abort_unless(Packages::offered(), 404);
        $request->validate(['upload' => ['required', 'uuid'], 'name' => ['required', 'string', 'max:300'], 'size' => ['required', 'integer', 'min:1']]);

        return new JsonResponse(['data' => $this->packages->store($course, $request->string('upload')->value(), $request->string('name')->value(), $request->integer('size'))], 201);
    }

    public function show(string $course, string $package): JsonResponse
    {
        $this->courses->authorize($course);
        abort_unless(DB::table('scorm_packages')->where('id', $package)->where('course_id', $course)->exists(), 404);

        return new JsonResponse(['data' => $this->packages->show([$package])[$package]]);
    }

    public function preview(Request $request, string $course, string $package, Player $player, CurrentPerson $person): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $player->preview($person->id(), $course, $package, PlayerController::origin($request))]);
    }

    public function results(string $course, string $item, ReadResults $results): JsonResponse
    {
        $this->courses->authorize($course);
        abort_unless(DB::table('course_activities')->where('id', $item)->where('course_id', $course)->where('type', 'SCORM')->exists(), 404);

        return new JsonResponse(['data' => $results->people($item, $this->courses->students($course))]);
    }
}
