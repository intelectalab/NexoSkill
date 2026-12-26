<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Platform\Application\Contracts\TransferBook;
use App\Modules\Teachers\Application\MoveContent;
use App\Modules\Teachers\Domain\Events\TransferMoved;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Llevar cursos de la cuenta personal de un docente a su institución. Se copian: su cuenta queda igual. */
final readonly class TransferController
{
    public function __construct(private TransferBook $book, private TenantContext $context, private CourseDirectory $courses, private CurrentPerson $me, private AuditTrail $audit) {}

    /** En su cuenta personal: a dónde puede llevarlos y qué. */
    public function mine(): JsonResponse
    {
        $courses = [];
        foreach ($this->courses->taught() as $id => $title) {
            $courses[] = ['id' => $id, 'title' => $title];
        }

        return new JsonResponse(['data' => ['institutions' => $this->book->institutions($this->email()), 'courses' => $courses, 'bank' => $this->general(), 'sent' => $this->book->sent((string) $this->context->tenantId())]]);
    }

    public function ask(Request $request): JsonResponse
    {
        $request->validate(['to' => ['required', 'uuid'], 'courses' => ['present', 'array', 'max:50'], 'courses.*' => ['uuid', 'distinct'], 'bank' => ['required', 'boolean'], 'declares' => ['accepted']],
            ['to.*' => 'Elige una institución.', 'courses.*' => 'Elige hasta 50 cursos.', 'declares.*' => 'Confirma que puedes compartir este material.']);
        $mine = $this->courses->taught();
        $items = [];
        foreach ($request->array('courses') as $id) {
            is_string($id) && isset($mine[$id]) || abort(404);
            $items[] = ['type' => 'COURSE', 'id' => $id, 'title' => $mine[$id]];
        }
        if ($request->boolean('bank') && $this->general() > 0) {
            $items[] = ['type' => 'BANK', 'id' => null, 'title' => 'Banco general'];
        }
        if ($items === []) {
            throw ValidationException::withMessages(['courses' => 'Elige al menos un curso.']);
        }
        $to = $request->string('to')->value();
        $id = $this->book->ask((string) $this->context->tenantId(), $this->email(), $to, $items);
        $this->audit->note('transfer.asked', 'tenant', (string) $this->context->tenantId(), ['count' => count($items)]);
        $name = trim((string) DB::table('users')->where('id', $this->me->id())->selectRaw("first_name || ' ' || last_name as name")->value('name'));
        $this->context->runForTenant($to, fn () => event(new TransferMoved($id, null, 'ASKED', false, total: count($items), teacher: $name)));

        return $this->mine();
    }

    /** En la institución: los pedidos de sus docentes. */
    public function received(): JsonResponse
    {
        return new JsonResponse(['data' => $this->book->received((string) $this->context->tenantId())]);
    }

    public function decide(Request $request, string $transfer): JsonResponse
    {
        $request->validate(['accept' => ['required', 'boolean']]);
        $accept = $request->boolean('accept');
        abort_unless($this->book->decide($transfer, (string) $this->context->tenantId(), $accept), 409, 'Ese pedido ya se atendió.');
        $asked = array_values(array_filter($this->book->received((string) $this->context->tenantId()), fn (array $t): bool => $t['id'] === $transfer))[0];
        $this->audit->note($accept ? 'transfer.accepted' : 'transfer.rejected', 'user', $asked['teacher_id'], ['count' => count($asked['items'])]);
        $accept ? MoveContent::dispatch($transfer) : event(new TransferMoved($transfer, $asked['teacher_id'], 'REJECTED', false, total: count($asked['items'])));

        return $this->received();
    }

    /** Un docente, en su institución: por dónde traer lo que armó en su cuenta personal. */
    public function personal(): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->book->personalAccount($this->email())]]);
    }

    /** Cuántas preguntas suyas hay en el banco general de su cuenta. */
    private function general(): int
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')->whereNull('b.course_id')->where('q.status', '<>', 'ARCHIVED')->count();
    }

    private function email(): string
    {
        return (string) (DB::table('users')->where('id', $this->me->id())->value('email') ?? abort(409, 'Tu cuenta no tiene correo.'));
    }
}
