<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\Enrollments;
use App\Modules\Courses\Application\Waitlist;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final readonly class ParticipantController
{
    public function __construct(private CourseAccess $access, private Enrollments $enrollments, private PaidModules $modules, private Waitlist $waitlist) {}

    public function index(string $course): JsonResponse
    {
        $this->access->authorize($course);
        $groups = DB::table('course_groups')->join('groups', 'groups.id', '=', 'course_groups.group_id')
            ->where('course_groups.course_id', $course)->orderBy('groups.name')->get(['groups.id', 'groups.name']);

        // Quién está al día para avanzar, sin montos: un docente nunca los ve
        $paid = $this->modules->upToDate($course);
        $students = array_map(fn (array $s): array => [...$s, 'up_to_date' => $paid[$s['id']] ?? null], $this->enrollments->participants($course));

        return new JsonResponse(['data' => ['students' => $students, 'groups' => $groups, 'waiting' => $this->waitlist->shown($course)]]);
    }

    public function store(Request $request, string $course, StudentDirectory $people): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate([
            'student_ids' => ['required_without:list', 'array', 'max:2000'], 'student_ids.*' => ['string'],
            'list' => ['required_without:student_ids', 'string', 'max:100000'],
        ], ['list.*' => 'Pega los correos o códigos, uno por línea.']);

        if ($request->has('list')) {
            return new JsonResponse(['data' => $this->enrollments->enrollList($course, $request->string('list')->value())]);
        }

        /** @var list<string> $ids */
        $ids = $request->input('student_ids');

        return new JsonResponse(['data' => ['added' => $this->enrollments->enroll($course, $people->only($ids), 'person', withinSeats: true), 'unknown' => []]]);
    }

    public function destroy(string $course, string $student): JsonResponse
    {
        $this->access->authorize($course);
        $this->enrollments->remove($course, $student);

        return new JsonResponse(null, 204);
    }

    public function dropWaiting(string $course, string $student): JsonResponse
    {
        $this->access->authorize($course);
        $this->waitlist->leave($course, $student);

        return new JsonResponse(null, 204);
    }

    public function linkGroup(Request $request, string $course): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate(['group_id' => ['required', 'uuid', 'exists:groups,id']], ['group_id.*' => 'Elige una sección.']);

        return new JsonResponse(['data' => ['added' => $this->enrollments->linkGroup($course, $request->string('group_id')->value())]]);
    }

    public function unlinkGroup(string $course, string $group): JsonResponse
    {
        $this->access->authorize($course);
        $this->enrollments->unlinkGroup($course, $group);

        return new JsonResponse(null, 204);
    }
}
