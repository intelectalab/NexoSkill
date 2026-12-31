<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Groups;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Solo el administrador. Los docentes las ven al matricular. */
final readonly class GroupController
{
    public function __construct(private Groups $groups) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->groups->list()]);
    }

    public function store(Request $request): JsonResponse
    {
        $id = self::unique(fn (): string => $this->groups->create(self::name($request)));

        return new JsonResponse(['data' => ['id' => $id]], 201);
    }

    public function update(Request $request, string $group): JsonResponse
    {
        $this->exists($group);
        self::unique(fn () => $this->groups->rename($group, self::name($request)));

        return new JsonResponse(null, 204);
    }

    public function destroy(string $group): JsonResponse
    {
        $this->exists($group);
        $this->groups->delete($group);

        return new JsonResponse(null, 204);
    }

    public function members(string $group): JsonResponse
    {
        $this->exists($group);

        return new JsonResponse(['data' => $this->groups->members($group)]);
    }

    public function addMembers(Request $request, string $group, StudentDirectory $people, CurrentPerson $person): JsonResponse
    {
        $this->exists($group);
        $request->validate([
            'student_ids' => ['required_without:list', 'array', 'max:2000'], 'student_ids.*' => ['string'],
            'list' => ['required_without:student_ids', 'string', 'max:100000'],
        ], ['list.*' => 'Pega los correos o códigos, uno por línea.']);
        $pay = HandPay::of($request, $person);

        if ($request->has('list')) {
            return new JsonResponse(['data' => $this->groups->addList($group, $request->string('list')->value(), $pay)]);
        }

        /** @var list<string> $ids */
        $ids = $request->input('student_ids');

        return new JsonResponse(['data' => ['added' => $this->groups->addMembers($group, $people->only($ids), $pay), 'unknown' => []]]);
    }

    public function removeMember(string $group, string $student): JsonResponse
    {
        $this->exists($group);
        $this->groups->removeMember($group, $student);

        return new JsonResponse(null, 204);
    }

    private function exists(string $group): void
    {
        abort_unless(DB::table('groups')->where('id', $group)->exists(), 404);
    }

    private static function name(Request $request): string
    {
        $request->validate(['name' => ['required', 'string', 'max:80']], ['name.*' => 'Escribe el nombre de la sección, de hasta 80 letras.']);

        return $request->string('name')->squish()->value();
    }

    /**
     * @template T
     *
     * @param  callable(): T  $save
     * @return T
     */
    private static function unique(callable $save): mixed
    {
        try {
            return $save();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => 'Ya hay una sección con ese nombre.']);
        }
    }
}
