<?php

declare(strict_types=1);

namespace App\Modules\Training\Http;

use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Training\Application\Assignments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Lo que le toca a cada persona, hasta cuándo y qué tiene al día. */
final readonly class MyTrainingController
{
    public function __construct(private Assignments $assignments, private CurrentPerson $person, private TenantContext $context, private Features $features) {}

    public function show(): JsonResponse
    {
        $id = $this->person->id();
        $data = $this->context->elevate(function () use ($id): array {
            if (! $this->features->trains()) {
                return ['area' => null, 'courses' => []];
            }
            // A quien entró hoy se le inscribe al abrir su inicio, sin esperar a mañana
            $this->assignments->sync($id);

            return ['area' => DB::table('org_area_members as m')->join('org_areas as a', 'a.id', '=', 'm.area_id')->where('m.user_id', $id)->value('a.name'), 'courses' => array_values($this->mine($id))];
        });

        return new JsonResponse(['data' => $data]);
    }

    /** Lleva otra vez un curso que venció o está por vencer. Lo anterior sigue contando hasta su fecha. */
    public function renew(string $course, CourseCompletion $completion): JsonResponse
    {
        $id = $this->person->id();
        $this->context->elevate(function () use ($id, $course, $completion): void {
            abort_unless($this->mine($id)[$course]['can_renew'] ?? false, 404);
            $completion->restart($course, $id);
        });

        return $this->show();
    }

    /**
     * Un curso pedido dos veces se muestra una: si alguna lo exige, es obligatorio, y vale la fecha más próxima.
     *
     * @return array<string, array{course_id: string, title: string, required: bool, percent: int, state: string, due_on: string, valid_until: string|null, renew_months: int|null, can_renew: bool}>
     */
    private function mine(string $id): array
    {
        $all = $this->assignments->all();
        $standings = $this->assignments->standings($all, $id);
        $soon = $this->assignments->today(Assignments::RENEW_BEFORE);
        $mine = [];
        foreach ($all as $a) {
            $one = $standings[$a->id][0] ?? null;
            $before = $mine[$a->course_id] ?? null;
            if ($one === null || ($before !== null && $before['due_on'] <= $one['due_on'] && $before['state'] !== 'OK')) {
                if ($one !== null && $a->is_required) {
                    $mine[$a->course_id]['required'] = true;
                }

                continue;
            }
            $mine[$a->course_id] = ['course_id' => $a->course_id, 'title' => $a->title, 'required' => (bool) $a->is_required || ($before['required'] ?? false), 'percent' => $one['percent'], 'state' => $one['state'],
                'due_on' => $one['due_on'], 'valid_until' => $one['valid_until'], 'renew_months' => $a->renew_months,
                // Con 100 % todavía es el de antes: al empezar otra vez, baja
                'can_renew' => $one['percent'] === 100 && $one['valid_until'] !== null && $one['valid_until'] <= $soon];
        }
        uasort($mine, fn (array $a, array $b): int => [$a['state'] === 'OK', ! $a['required'], $a['due_on']] <=> [$b['state'] === 'OK', ! $b['required'], $b['due_on']]);

        return $mine;
    }
}
