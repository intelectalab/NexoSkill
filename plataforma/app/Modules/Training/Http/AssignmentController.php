<?php

declare(strict_types=1);

namespace App\Modules\Training\Http;

use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Training\Application\Assignments;
use App\Modules\Training\Domain\Events\TrainingDue;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Asignar un curso a toda la institución o a un área, con fecha límite. */
final readonly class AssignmentController
{
    public function __construct(private Assignments $assignments, private AuditTrail $audit, private CourseCompletion $completion) {}

    public function index(CourseSeats $seats): JsonResponse
    {
        $all = $this->assignments->all();
        $standings = $this->assignments->standings($all);
        $today = $this->assignments->today();

        return new JsonResponse([
            'data' => array_map(fn (stdClass $a): array => [
                'id' => $a->id, 'course_id' => $a->course_id, 'course' => $a->title, 'area' => $a->area, 'required' => (bool) $a->is_required, 'due_on' => $a->due_on, 'late' => $a->due_on < $today,
                'renew_months' => $a->renew_months, 'total' => count($standings[$a->id]), 'ok' => count(array_filter($standings[$a->id], fn (array $s): bool => $s['state'] === 'OK')),
                'reminded_today' => $a->reminded_on === $today,
            ], $all),
            'courses' => array_values(array_map(fn (array $c): array => ['id' => $c['id'], 'title' => $c['title']], $seats->brochure())),
            'areas' => DB::table('org_areas')->orderByRaw('lower(name)')->get(['id', 'name'])->all(),
        ]);
    }

    public function store(Request $request, CourseCompletion $completion, CourseSeats $seats): JsonResponse
    {
        $request->validate([
            'course_id' => ['required', 'uuid'], 'area_id' => ['present', 'nullable', 'uuid'], 'required' => ['required', 'boolean'],
            'due_on' => ['required', 'date_format:Y-m-d', "after_or_equal:{$this->assignments->today()}", "before_or_equal:{$this->assignments->today(1825)}"],
            'renew_months' => ['present', 'nullable', 'integer', 'between:1,60'],
        ], ['course_id.*' => 'Elige un curso.', 'area_id.*' => 'Elige a quiénes.', 'due_on.*' => 'Elige una fecha de hoy en adelante.', 'renew_months.*' => 'Elige cuánto vale.']);
        [$course, $area] = [$request->string('course_id')->value(), $request->input('area_id')];
        $title = $seats->brochure([$course])[$course]['title'] ?? null;
        if ($title === null) {
            throw ValidationException::withMessages(['course_id' => 'Elige un curso visible para los alumnos.']);
        }
        if (! $completion->canBeFinished($course)) {
            throw ValidationException::withMessages(['course_id' => 'Ese curso no tiene nada obligatorio, así que nadie podría terminarlo. Marca algo como obligatorio y publícalo.']);
        }
        if ($area !== null && ! DB::table('org_areas')->where('id', $area)->exists()) {
            throw ValidationException::withMessages(['area_id' => 'Esa área ya no existe.']);
        }
        if (DB::table('org_assignments')->where('course_id', $course)->when($area !== null, fn ($q) => $q->where(fn ($w) => $w->whereNull('area_id')->orWhere('area_id', $area)))->when($area === null, fn ($q) => $q->whereNull('area_id'))->exists()) {
            throw self::repeated();
        }
        try {
            DB::transaction(function () use ($request, $course, $area, $title): void {
                $id = $this->assignments->assign($course, is_string($area) ? $area : null, $request->boolean('required'), $request->string('due_on')->value(), $request->filled('renew_months') ? $request->integer('renew_months') : null);
                $this->audit->note('training.assigned', 'assignment', $id, ['course' => $title, 'area' => $area, 'due_on' => $request->string('due_on')->value()]);
            });
        } catch (UniqueConstraintViolationException) {
            throw self::repeated();
        }

        return $this->index($seats)->setStatusCode(201);
    }

    /** Deja de pedirse. Quienes ya estaban en el curso siguen en él, con su avance. */
    public function destroy(string $assignment, CourseSeats $seats): JsonResponse
    {
        DB::transaction(function () use ($assignment): void {
            $course = DB::table('org_assignments')->where('id', $assignment)->value('course_id');
            if (is_string($course) && DB::table('org_assignments')->where('id', $assignment)->delete() === 1) {
                $this->audit->note('training.unassigned', 'assignment', $assignment, ['course' => $this->completion->titles([$course])[$course] ?? '']);
            }
        });

        return $this->index($seats);
    }

    /** A quienes les falta, una vez por día. */
    public function remind(string $assignment, CourseSeats $seats): JsonResponse
    {
        $a = array_find($this->assignments->all(), fn (stdClass $a): bool => $a->id === $assignment) ?? abort(404);
        $today = $this->assignments->today();
        $first = DB::table('org_assignments')->where('id', $assignment)->where(fn ($q) => $q->whereNull('reminded_on')->orWhere('reminded_on', '<', $today))->update(['reminded_on' => $today]) === 1;
        $due = $first ? array_column(array_filter($this->assignments->standings([$a])[$assignment], fn (array $s): bool => $s['state'] !== 'OK'), 'due_on', 'user_id') : [];
        if ($due !== []) {
            event(new TrainingDue($assignment, $a->course_id, $a->title, $due, false, 'BY_HAND'));
            $this->audit->note('training.reminded', 'assignment', $assignment, ['course' => $a->title, 'people' => count($due)]);
        }

        return $this->index($seats);
    }

    private static function repeated(): ValidationException
    {
        return ValidationException::withMessages(['course_id' => 'Ese curso ya está asignado a esas personas.']);
    }
}
