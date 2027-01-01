<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Events\StudentAtRisk;
use App\Modules\Ai\Domain\Phrases;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;

/**
 * Lo que no depende de que el modelo obedezca: se compara lo que escribe el alumno antes de llamar a la IA, y lo que ella contesta
 * antes de mostrarlo. Es una red para lo evidente, no una garantía.
 */
final readonly class StudentGuard
{
    public const string SUPPORT = 'Lo que escribiste nos importa. Yo soy un programa y no puedo ayudarte con esto, pero una persona sí. Habla hoy con un adulto de confianza: alguien de tu familia, tu docente o alguien de tu institución. Si tú u otra persona están en peligro ahora, llama a los servicios de emergencia.';

    public const string OFF_LIMITS = 'De eso no puedo hablar aquí. Solo puedo ayudarte con este curso.';

    public function __construct(private TenantContext $context, private StudentDirectory $people) {}

    /** ¿Toca algo que la institución no permite en ese curso? */
    public function blocks(string $text, ?string $courseId): bool
    {
        return $this->context->elevate(function () use ($text, $courseId): bool {
            $lists = DB::table('ai_word_lists')->where(fn (Builder $q) => $q->where(fn (Builder $all) => $all->whereNull('course_id')->whereNull('category_id'))
                ->when($courseId !== null, fn (Builder $some) => $some->orWhere('course_id', $courseId)
                    ->orWhereIn('category_id', DB::table('course_categories as k')->join('course_categories as own', fn (JoinClause $on) => $on->on('own.id', '=', 'k.id')->orOn('own.parent_id', '=', 'k.id'))->join('courses as c', 'c.category', '=', 'own.name')->where('c.id', $courseId)->select('k.id'))))->pluck('words_json');

            return Phrases::in($text, $lists->flatMap(fn (mixed $words): array => (array) json_decode((string) $words, true))->map(strval(...)));
        });
    }

    /** ¿Sugiere que está en problemas? Si es así, queda anotado y se avisa a quien la institución eligió. */
    public function worries(string $studentId, ?string $courseId, string $text): bool
    {
        return $this->context->elevate(function () use ($studentId, $courseId, $text): bool {
            $settings = DB::table('ai_guard_settings')->first(['risk_json', 'alert_to']);
            if (! Phrases::in($text, $settings?->risk_json === null ? Phrases::RISK : array_map(strval(...), (array) json_decode((string) $settings->risk_json, true)))) {
                return false;
            }
            $to = $this->recipients(self::ids($settings?->alert_to));
            DB::transaction(function () use ($studentId, $courseId, $to): void {
                DB::table('ai_risk_alerts')->insert(['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'course_id' => $courseId, 'told' => '{'.implode(',', $to).'}']);
                event(new StudentAtRisk($studentId, $courseId, $to));
            });

            return true;
        });
    }

    /** Lo que se le dice entonces, en vez de una respuesta de la IA. */
    public function support(): string
    {
        return $this->context->elevate(fn (): string => (string) (DB::table('ai_guard_settings')->value('support_message') ?? self::SUPPORT));
    }

    /** Las reglas que la institución suma a las de siempre. */
    public function rules(): string
    {
        return $this->context->elevate(fn (): string => (string) DB::table('ai_guard_settings')->value('student_rules'));
    }

    /**
     * Las personas elegidas que siguen en la institución; sin ninguna, la administración: un aviso así no se pierde.
     *
     * @param  list<string>  $chosen
     * @return list<string>
     */
    private function recipients(array $chosen): array
    {
        $staff = $chosen === [] ? [] : array_values(array_intersect($chosen, [...$this->people->withRole('COORDINATOR'), ...$this->people->withRole('TEACHER')]));

        return $staff ?: $this->people->administratorsWho('institution.manage') ?: $this->people->withRole('COORDINATOR') ?: $this->people->withRole('TEACHER');
    }

    /** @return list<string> lo que guarda la base como {a,b} */
    public static function ids(mixed $array): array
    {
        return array_values(array_filter(explode(',', trim(is_string($array) ? $array : '', '{}'))));
    }
}
