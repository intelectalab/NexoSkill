<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Lti\Application\OpenTool;
use App\Modules\Lti\Application\Tools;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Registrar herramientas externas, ponerlas en un curso y abrirlas. */
final readonly class ToolController
{
    public function __construct(private Tools $tools, private OpenTool $opens) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => ['ours' => $this->tools->ours(), 'tools' => $this->tools->all()]]);
    }

    public function store(Request $request, CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => ['id' => $this->tools->save(null, $this->clean($request), $person->id())]], 201);
    }

    public function update(Request $request, string $tool, CurrentPerson $person): JsonResponse
    {
        if ($request->has('open')) {
            $request->validate(['open' => ['boolean']]);
            $this->tools->open($tool, $request->boolean('open'));
        } else {
            $this->tools->save($tool, $this->clean($request), $person->id());
        }

        return $this->index();
    }

    public function choices(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tools->choices()]);
    }

    public function show(string $course, string $item, CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => $this->opens->show($person->id(), $course, $item)]);
    }

    public function open(string $course, string $item, CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->opens->forStudent($person->id(), $course, $item)]]);
    }

    public function look(string $course, string $item, CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->opens->forTeacher($person->id(), $course, $item)]]);
    }

    public function results(string $course, string $item, CourseDirectory $courses, StudentDirectory $people): JsonResponse
    {
        $courses->authorize($course);
        abort_unless(DB::table('course_activities')->where('id', $item)->where('course_id', $course)->where('type', 'EXTERNAL')->exists(), 404);
        $rows = DB::table('lti_tool_results')->where('activity_id', $item)->get()->keyBy('student_id');
        $list = [];
        foreach ($people->describe($courses->students($course)) as $id => $who) {
            $r = $rows->get($id);
            $list[] = ['id' => $id, 'name' => "{$who['last_name']}, {$who['first_name']}", 'state' => $r->state ?? null, 'percent' => $r === null || $r->percent === null ? null : (float) $r->percent, 'at' => $r->scored_at ?? $r->opened_at ?? null];
        }
        usort($list, fn (array $a, array $b): int => strcasecmp(Str::ascii($a['name']), Str::ascii($b['name'])));

        return new JsonResponse(['data' => $list]);
    }

    /** @return array{name: string, login_url: string, launch_url: string, keys_url: string|null, sends_names: bool} */
    private function clean(Request $request): array
    {
        $request->validate([
            'name' => ['required', 'string', 'max:160'], 'login_url' => ['required', 'string', 'max:1000'], 'launch_url' => ['required', 'string', 'max:1000'], 'keys_url' => ['nullable', 'string', 'max:1000'], 'sends_names' => ['required', 'boolean'],
        ], ['name.*' => 'Escribe un nombre de hasta 160 letras.', 'login_url.*' => 'Pega la dirección de ingreso.', 'launch_url.*' => 'Pega la dirección de apertura.', 'keys_url.*' => 'Es demasiado larga.']);
        $keys = $request->string('keys_url')->trim()->value();

        return ['name' => $request->string('name')->squish()->value(), 'login_url' => $request->string('login_url')->trim()->value(), 'launch_url' => $request->string('launch_url')->trim()->value(), 'keys_url' => $keys === '' ? null : $keys, 'sends_names' => $request->boolean('sends_names')];
    }
}
