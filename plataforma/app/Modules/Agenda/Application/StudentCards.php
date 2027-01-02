<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Security\Qr;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los carnés: uno por alumno, con un código propio. Cambiar o anular uno no toca la asistencia que ya registró. */
final readonly class StudentCards
{
    /** Diez hojas de nueve. Dibujar cada QR toma tiempo: una lista larga se pide por partes. */
    public const int PAGE = 90;

    /** Sin las letras y números que se confunden al copiarlos a mano: O y 0, I, L y 1. */
    private const string LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseStanding $standing, private StudentDirectory $people, private AuditTrail $audit) {}

    /** El código como va en la base, aunque lo escriban en minúsculas, con espacios o traiga toda la dirección del QR. */
    public static function code(string $written): string
    {
        return Str::limit((string) preg_replace('/[^A-Z0-9]/', '', Str::upper(Str::contains($written, '#') ? Str::afterLast($written, '#') : $written)), 12, '');
    }

    /**
     * Los carnés de una sección, de un curso o de quienes se eligieron. A quien nunca tuvo, se le hace; a quien se le anuló,
     * solo si se pide con `again`.
     *
     * @param  list<string>|null  $students
     * @return array{cards: list<array<string, mixed>>, total: int}
     */
    public function prepare(?string $groupId, ?string $courseId, ?array $students, int $page, bool $again = false): array
    {
        $courseId === null || $this->courses->authorize($courseId);
        $ids = match (true) {
            $groupId !== null => $this->standing->among([$groupId], $this->people->withRole('STUDENT')),
            $courseId !== null => $this->courses->students($courseId),
            default => $this->people->only($students ?? []),
        };
        $names = $this->names($ids);
        $shown = array_slice($names, ($page - 1) * self::PAGE, self::PAGE, true);
        $made = DB::transaction(function () use ($shown, $again): int {
            // Dos personas los piden a la vez: la segunda ya los encuentra hechos
            $this->alone();
            $have = DB::table('student_cards')->whereIn('student_id', array_keys($shown))->when($again, fn ($q) => $q->where('status', 'ACTIVE')->whereNull('ends_at'))->pluck('student_id')->all();
            $missing = array_values(array_diff(array_keys($shown), $have));
            DB::table('student_cards')->insert(array_map($this->fresh(...), $missing));

            return count($missing);
        });
        $made === 0 || $this->audit->note('card.issued', 'student_card', null, ['count' => $made]);

        return ['cards' => $this->rows($shown), 'total' => count($names)];
    }

    /**
     * Otro carné para el mismo alumno. El anterior deja de servir ya, o sigue unos días mientras llega el nuevo.
     *
     * @return array<string, mixed>
     */
    public function renew(string $cardId, int $days): array
    {
        $student = DB::transaction(function () use ($cardId, $days): string {
            $this->alone();
            $card = DB::table('student_cards')->where('id', $cardId)->first() ?? abort(404);
            // Un segundo clic no hace un tercero
            if ($card->status === 'ACTIVE' && $card->ends_at === null) {
                $active = DB::table('student_cards')->where('student_id', $card->student_id)->where('status', 'ACTIVE');
                // A lo más dos a la vez: uno más viejo ya no hace falta
                (clone $active)->whereNotNull('ends_at')->update(self::revoked());
                $days === 0 ? $active->update(self::revoked()) : $active->where('id', $cardId)->update(['ends_at' => now()->addDays($days)]);
                DB::table('student_cards')->insert($this->fresh($card->student_id));
                $this->audit->note('card.renewed', 'person', $card->student_id);
            }

            return $card->student_id;
        });

        return $this->rows($this->names([$student]))[0] ?? abort(404);
    }

    /** @return array<string, mixed> cómo queda ese alumno */
    public function revoke(string $cardId): array
    {
        $student = DB::table('student_cards')->where('id', $cardId)->value('student_id') ?? abort(404);
        if (DB::table('student_cards')->where('id', $cardId)->where('status', 'ACTIVE')->update(self::revoked()) === 1) {
            $this->audit->note('card.revoked', 'person', $student);
        }

        return $this->rows($this->names([$student]))[0] ?? abort(404);
    }

    private function alone(): void
    {
        DB::select('select pg_advisory_xact_lock(hashtextextended(?, 99))', [(string) $this->context->tenantId()]);
    }

    /** @return array{status: string, revoked_at: Carbon} */
    private static function revoked(): array
    {
        return ['status' => 'REVOKED', 'revoked_at' => now()];
    }

    /** @return array<string, mixed> */
    private function fresh(string $studentId): array
    {
        $code = '';
        for ($i = 0; $i < 8; $i++) {
            $code .= self::LETTERS[random_int(0, strlen(self::LETTERS) - 1)];
        }

        return ['id' => (string) Str::uuid(), 'tenant_id' => $this->context->tenantId(), 'student_id' => $studentId, 'code' => $code, 'issued_by' => $this->context->userId(), 'issued_at' => now()];
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string> por apellido
     */
    private function names(array $ids): array
    {
        $people = $this->people->describe(array_values(array_unique($ids)));
        uasort($people, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));

        return array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $people);
    }

    /**
     * @param  array<string, string>  $names
     * @return list<array<string, mixed>>
     */
    private function rows(array $names): array
    {
        $cards = DB::table('student_cards')->whereIn('student_id', array_keys($names))->where('status', 'ACTIVE')
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()))->orderByDesc('issued_at')->get()->groupBy('student_id');
        $slug = DB::table('tenants')->where('id', $this->context->tenantId())->value('slug');
        $place = str_replace('{slug}', is_string($slug) ? $slug : '', config()->string('tenancy.institution_url'));

        return array_map(function (string $id, string $name) use ($cards, $place): array {
            $mine = $cards->get($id, new Collection);
            $now = $mine->firstWhere('ends_at', null);
            $before = $mine->first(fn (stdClass $c): bool => $c->ends_at !== null);

            return ['id' => $id, 'name' => $name,
                // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
                'card' => $now === null ? null : ['id' => $now->id, 'code' => $now->code, 'qr' => Qr::svg("$place/escanear#{$now->code}")],
                'before' => $before === null ? null : ['id' => $before->id, 'code' => $before->code, 'until' => Carbon::parse($before->ends_at)->toIso8601String()]];
        }, array_map(strval(...), array_keys($names)), array_values($names));
    }
}
