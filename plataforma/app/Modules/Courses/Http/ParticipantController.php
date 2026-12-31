<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Courses\Application\CourseAccess;
use App\Modules\Courses\Application\Enrollments;
use App\Modules\Courses\Application\StaffChoice;
use App\Modules\Courses\Application\Waitlist;
use App\Modules\Courses\Domain\CourseRole;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final readonly class ParticipantController
{
    public function __construct(private CourseAccess $access, private Enrollments $enrollments, private PaidModules $modules, private Waitlist $waitlist, private AuditTrail $audit, private CourseSales $sales) {}

    public function index(string $course, StudentDirectory $people): JsonResponse
    {
        $this->access->authorize($course);
        $groups = DB::table('course_groups')->join('groups', 'groups.id', '=', 'course_groups.group_id')
            ->where('course_groups.course_id', $course)->orderBy('groups.name')->get(['groups.id', 'groups.name']);

        // Quién está al día para avanzar, sin montos: un docente nunca los ve
        $paid = $this->modules->upToDate($course);
        $students = array_map(fn (array $s): array => [...$s, 'up_to_date' => $paid[$s['id']] ?? null], $this->enrollments->participants($course));

        // Quién entró sin comprar es dato de ventas: solo para quien las lleva
        $person = $this->access->person();
        if ($person->isAdministrator() && $person->may('sales.manage')) {
            $none = $this->sales->withoutOrder($course, array_values(array_map(fn (array $s): string => (string) $s['id'], array_filter($students, fn (array $s): bool => in_array($s['status'], Enrollments::INSIDE, true)))));
            $students = $none === null ? $students : array_map(fn (array $s): array => [...$s, 'no_order' => in_array($s['id'], $none, true)], $students);
        }

        /** @var array<string, string> $roles */
        $roles = DB::table('course_teachers')->where('course_id', $course)->pluck('role', 'user_id')->all();
        $names = $people->describe(array_keys($roles));
        $staff = array_map(fn (string $id, string $role): array => ['id' => $id, ...($names[$id] ?? ['first_name' => '', 'last_name' => '', 'email' => null, 'code' => null]), 'role' => $role], array_keys($roles), $roles);
        usort($staff, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));

        return new JsonResponse(['data' => ['staff' => $staff, 'can_choose_staff' => $this->access->person()->isAdministrator(), 'students' => $students, 'groups' => $groups, 'waiting' => $this->waitlist->shown($course), 'in_parts' => $this->sales->inParts([$course])[$course] ?? null,
            // Si alguno se entrega a mano, se da desde aquí
            'hands_certificate' => DB::table('certificate_settings')->where('course_id', $course)->where('is_enabled', true)->where('delivery', 'HAND')->exists()]]);
    }

    /** Agrega a alguien del personal o le cambia el papel. Solo el administrador: nadie se agrega solo a un curso ajeno. */
    public function staff(Request $request, string $course, string $person, StaffChoice $choice): JsonResponse
    {
        abort_unless($this->access->person()->isAdministrator(), 403);
        $this->access->authorize($course);
        $request->validate(['role' => ['required', Rule::enum(CourseRole::class)]], ['role.*' => 'Elige un papel.']);
        if (($problem = $choice->problem($course, [$person])) !== null) {
            return new JsonResponse($problem, $problem['code'] === 'NOT_STAFF' ? 404 : 422);
        }
        $role = $request->string('role')->value();
        DB::transaction(function () use ($course, $person, $role): void {
            DB::table('course_teachers')->upsert([['tenant_id' => DB::table('courses')->where('id', $course)->value('tenant_id'), 'course_id' => $course, 'user_id' => $person, 'role' => $role]], ['tenant_id', 'course_id', 'user_id'], ['role']);
            $this->audit->note('course.staff_set', 'course', $course, ['student' => $person, 'role' => ['TEACHER' => 'docente', 'ASSISTANT' => 'docente sin edición', 'TUTOR' => 'tutor'][$role]]);
        });

        return new JsonResponse(null, 204);
    }

    public function dropStaff(string $course, string $person): JsonResponse
    {
        abort_unless($this->access->person()->isAdministrator(), 403);
        $this->access->authorize($course);
        DB::transaction(function () use ($course, $person): void {
            DB::table('course_teachers')->where('course_id', $course)->where('user_id', $person)->delete() > 0 && $this->audit->note('course.staff_removed', 'course', $course, ['student' => $person]);
        });

        return new JsonResponse(null, 204);
    }

    /** Desde cuándo y hasta cuándo entra. */
    public function dates(Request $request, string $course, string $student): JsonResponse
    {
        $this->access->authorize($course);
        [$from, $to] = self::period($request);
        $this->enrollments->setDates($course, $student, $from, $to);

        return new JsonResponse(null, 204);
    }

    /** @return array{string|null, string|null} */
    private static function period(Request $request): array
    {
        $request->validate(['starts_on' => ['nullable', 'date_format:Y-m-d'], 'ends_on' => ['nullable', 'date_format:Y-m-d', ...($request->filled('starts_on') ? ['after_or_equal:starts_on'] : [])]],
            ['ends_on.after_or_equal' => 'No puede terminar antes de empezar.', '*.date_format' => 'Elige una fecha.']);

        return [$request->string('starts_on')->value() ?: null, $request->string('ends_on')->value() ?: null];
    }

    public function store(Request $request, string $course, StudentDirectory $people): JsonResponse
    {
        $this->access->authorize($course);
        $request->validate([
            'student_ids' => ['required_without:list', 'array', 'max:2000'], 'student_ids.*' => ['string'],
            'list' => ['required_without:student_ids', 'string', 'max:100000'],
        ], ['list.*' => 'Pega los correos o códigos, uno por línea.']);

        [$from, $to] = self::period($request);
        $pay = HandPay::of($request, $this->access->person());
        if ($request->has('list')) {
            return new JsonResponse(['data' => $this->enrollments->enrollList($course, $request->string('list')->value(), $from, $to, $pay)]);
        }

        /** @var list<string> $ids */
        $ids = $request->input('student_ids');

        return new JsonResponse(['data' => ['added' => $this->enrollments->enroll($course, $people->only($ids), 'person', withinSeats: true, startsOn: $from, endsOn: $to, pay: $pay), 'unknown' => []]]);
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

        return new JsonResponse(['data' => ['added' => $this->enrollments->linkGroup($course, $request->string('group_id')->value(), HandPay::of($request, $this->access->person()))]]);
    }

    public function unlinkGroup(string $course, string $group): JsonResponse
    {
        $this->access->authorize($course);
        $this->enrollments->unlinkGroup($course, $group);

        return new JsonResponse(null, 204);
    }
}
