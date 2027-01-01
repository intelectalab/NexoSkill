<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\CreditProblem;
use App\Modules\Ai\Domain\Events\CreditNews;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use stdClass;

/** El saldo de la institución. Solo lo mueven las funciones de la base: aquí se piden y se cuentan. */
final readonly class Credits
{
    private const string MONTH = "date_trunc('month', now() at time zone 'America/Lima') at time zone 'America/Lima'";

    private const array SOURCES = ['PURCHASE' => 'Compra de créditos', 'PLAN' => 'Créditos básicos de tu plan', 'WELCOME' => 'De bienvenida, para probar', 'GIFT' => 'De regalo'];

    public function __construct(private TenantContext $context, private AiProvider $provider, private Accounts $accounts) {}

    /**
     * Aparta los créditos de un pedido. El precio sale de la tarifa guardada, nunca de quien lo pide.
     *
     * @param  array<string, int>  $items  cuántos de cada cosa
     * @return array{id: string, is_new: bool} no es nuevo si es el mismo pedido otra vez
     */
    public function reserve(string $key, string $purpose, array $items, string $description, ?string $courseId): array
    {
        $this->provider->isOpen() || throw CreditProblem::closed();
        try {
            $row = DB::selectOne('select id, is_new from app.ai_reserve(?, ?, ?, ?, ?)', [$key, $purpose, json_encode($items, JSON_THROW_ON_ERROR), $description, $courseId]);
        } catch (QueryException $e) {
            throw CreditProblem::from($e) ?? $e;
        }

        return ['id' => (string) $row?->id, 'is_new' => (bool) $row?->is_new];
    }

    /**
     * Varios pedidos que van juntos: o alcanza para todos, o no se empieza ninguno.
     *
     * @param  array<string, int>  $items  el total de cada cosa
     */
    public function demand(CurrentPerson $me, array $items): void
    {
        $this->provider->isOpen() || throw CreditProblem::closed();
        $isOwn = $this->accounts->isOwn();
        $isOwn || DB::scalar('select app.ai_grant()');
        $tariff = json_decode((string) DB::scalar('select app.ai_tariff()'), true);
        $need = array_sum(array_map(fn (string $code, int $n): int => $tariff[$code] * $n, array_keys($items), $items));
        $limit = $me->isAdministrator() ? 0 : (int) DB::table('ai_credit_settings')->value('teacher_limit');
        $used = $limit > 0 ? $this->used($me->id()) : 0;
        if ($limit > 0 && $used + $need > $limit) {
            throw CreditProblem::overLimit($need, $used, $limit);
        }
        // Con su propia cuenta no gasta créditos: solo cuenta el máximo de cada docente
        if ($isOwn) {
            return;
        }
        $have = (int) DB::scalar('select app.ai_balance()');
        $have >= $need || throw CreditProblem::short($need, $have);
    }

    /**
     * Cobra solo lo entregado; lo demás vuelve a su lote. Corre en la cola, con permiso del servidor.
     *
     * @param  array<string, int>  $delivered
     * @param  array<string, mixed>|null  $result
     */
    public function settle(string $jobId, array $delivered, ?array $result, ?string $problem = null): void
    {
        $this->context->elevate(function () use ($jobId, $delivered, $result, $problem): void {
            DB::transaction(function () use ($jobId, $delivered, $result, $problem): void {
                $open = DB::table('ai_jobs')->where('id', $jobId)->where('status', 'RESERVED')->lockForUpdate()->exists();
                DB::scalar('select app.ai_settle(?, ?)', [$jobId, json_encode((object) $delivered, JSON_THROW_ON_ERROR)]);
                // Si ya se había cerrado por tardar demasiado, no se cobró: tampoco se entrega
                $open && DB::table('ai_jobs')->where('id', $jobId)->update([
                    'result_json' => $result === null ? null : json_encode($result, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'problem' => $problem,
                ]);
            });
            $this->accounts->isOwn() || $this->warnLow();
        });
    }

    public function note(string $jobId, string $task, Spent $spent, int $version): void
    {
        $this->context->elevate(fn () => DB::table('ai_usage')->insert(['tenant_id' => $this->context->tenantId(), 'job_id' => $jobId, 'task' => $task, 'model' => mb_substr($spent->model, 0, 60), 'prompt_version' => $version,
            'input_tokens' => $spent->inputTokens, 'output_tokens' => $spent->outputTokens, 'cost_usd' => round($spent->usd, 6)]));
    }

    /** Avisa a la administración una vez al mes, cuando queda menos de lo que ella eligió. */
    private function warnLow(): void
    {
        $left = (int) DB::scalar('select app.ai_balance()');
        $line = (int) (DB::table('ai_credit_settings')->value('low_balance') ?? 20);
        if ($left < $line) {
            event(new CreditNews('Quedan '.CreditProblem::credits($left).' de IA', 'Sin créditos no se puede crear con IA. Todo lo demás sigue igual.', 'ai-low:'.now('America/Lima')->format('Y-m'), 'WARNING'));
        }
    }

    /**
     * Lo que ve quien crea contenido. Nunca lleva precios en soles.
     *
     * @return array<string, mixed>
     */
    public function show(CurrentPerson $me): array
    {
        if (! $this->provider->isOpen()) {
            return ['open' => false];
        }
        DB::scalar('select app.ai_grant()');
        $all = $me->isAdministrator();
        $settings = DB::table('ai_credit_settings')->first();

        return [
            'open' => true,
            // Paga la cuenta de la institución: el saldo de la plataforma no se toca
            'own' => $this->accounts->isOwn(),
            'balance' => (int) DB::scalar('select app.ai_balance()'),
            'lots' => DB::table('ai_credit_lots')->where('remaining', '>', 0)->where('expires_at', '>', now())->orderBy('expires_at')->get(['source', 'remaining', 'expires_at'])->all(),
            'tariff' => json_decode((string) DB::scalar('select app.ai_tariff()'), true),
            'used' => $this->used($all ? null : $me->id()),
            'monthly' => $this->context->elevate($this->monthly(...)),
            'low_balance' => $settings->low_balance ?? 20,
            'teacher_limit' => $settings->teacher_limit ?? 0,
            'asked' => ! $all && DB::table('ai_credit_requests')->where('user_id', $me->id())->whereNull('closed_at')->exists(),
            ...($all ? ['people' => $this->people(), 'requests' => $this->requests(), 'helps' => $this->helps($settings)] : []),
            'movements' => $this->movements($all), 'movements_total' => $this->countMovements($all),
        ];
    }

    /** Lo que trae su plan cada mes; nulo si no tiene o si solo se entrega una vez. */
    private function monthly(): ?int
    {
        $s = DB::table('tenant_subscriptions')->first(['is_trial', 'price']);

        return $s === null || $s->is_trial || (float) $s->price === 0.0 ? null : ((int) DB::scalar("select app.limit_of('AI_CREDITS')") ?: null);
    }

    private function used(?string $userId): int
    {
        return (int) DB::table('ai_jobs')->when($userId, fn ($q) => $q->where('user_id', $userId))->whereRaw('created_at >= '.self::MONTH)->sum(DB::raw('coalesce(charged, reserved)'));
    }

    /** @return list<array{name: string, used: int}> */
    private function people(): array
    {
        return array_values(DB::table('ai_jobs as j')->leftJoin('users as u', 'u.id', '=', 'j.user_id')->whereRaw('j.created_at >= '.self::MONTH)->where('j.purpose', '<>', 'TUTOR')->where(DB::raw('coalesce(j.charged, j.reserved)'), '>', 0)
            ->groupBy('j.user_id', 'u.first_name', 'u.last_name')->orderByDesc('used')->get([DB::raw("trim(concat(u.first_name, ' ', u.last_name)) as name"), DB::raw('sum(coalesce(j.charged, j.reserved))::int as used')])
            ->map(fn (stdClass $r): array => ['name' => $r->name ?: 'Cuenta retirada', 'used' => $r->used])->all());
    }

    /**
     * La ayuda con IA para los alumnos: si está encendida y cuánto se usó este mes, sin decir qué preguntó cada quien.
     *
     * @return array{can: bool, on: bool, limit: int, used: int, students: int}
     */
    private function helps(?stdClass $settings): array
    {
        /** @var stdClass $month */
        $month = DB::table('ai_jobs')->where('purpose', 'TUTOR')->whereRaw('created_at >= '.self::MONTH)->where(DB::raw('coalesce(charged, reserved)'), '>', 0)->first([DB::raw('count(*)::int as used'), DB::raw('count(distinct user_id)::int as students')]);

        return ['can' => ! in_array(DB::table('tenant_settings')->value('level'), Tutor::TOO_YOUNG, true), 'on' => (bool) ($settings->student_on ?? false), 'limit' => (int) ($settings->student_limit ?? Tutor::MOST), 'used' => (int) $month->used, 'students' => (int) $month->students];
    }

    /** @return array<int, stdClass> */
    private function requests(): array
    {
        return DB::table('ai_credit_requests as r')->join('users as u', 'u.id', '=', 'r.user_id')->whereNull('r.closed_at')->orderBy('r.created_at')
            ->get(['r.id', 'r.needed', 'r.created_at', DB::raw("trim(concat(u.first_name, ' ', u.last_name)) as name")])->all();
    }

    /** @return list<array{at: string, detail: string, who: string, credits: int, own?: bool}> lo último primero. `own`: lo pagó la cuenta de la institución */
    private function movements(bool $all): array
    {
        $jobs = DB::table('ai_jobs as j')->leftJoin('users as u', 'u.id', '=', 'j.user_id')->where('j.charged', '>', 0)->where('j.purpose', '<>', 'TUTOR')->orderByDesc('j.created_at')->limit(200)
            ->when(! $all, fn ($q) => $q->where('j.user_id', $this->context->userId()))
            ->get(['j.created_at', 'j.description', 'j.charged', 'j.own_key', DB::raw("trim(concat(u.first_name, ' ', u.last_name)) as name")])
            ->map(fn (stdClass $j): array => ['at' => (string) $j->created_at, 'detail' => (string) $j->description, 'who' => (string) ($j->name ?: 'Cuenta retirada'), 'credits' => -(int) $j->charged, ...($j->own_key ? ['own' => true] : [])])->all();
        if (! $all) {
            return array_values($jobs);
        }
        $lots = DB::table('ai_credit_lots')->orderByDesc('created_at')->limit(200)->get(['created_at', 'source', 'credits', 'reason'])
            ->map(fn (stdClass $l): array => ['at' => (string) $l->created_at, 'detail' => self::SOURCES[$l->source].($l->source === 'GIFT' ? ": {$l->reason}" : ''), 'who' => 'NexoSkill', 'credits' => (int) $l->credits])->all();
        $back = DB::table('ai_credit_entries')->whereNull('job_id')->orderByDesc('created_at')->limit(50)->get(['created_at', 'delta'])
            ->map(fn (stdClass $e): array => ['at' => (string) $e->created_at, 'detail' => 'Devolución de una compra', 'who' => 'NexoSkill', 'credits' => (int) $e->delta])->all();
        $found = [...$jobs, ...$lots, ...$back];
        usort($found, fn (array $a, array $b): int => $b['at'] <=> $a['at']);

        return array_slice($found, 0, 200);
    }

    private function countMovements(bool $all): int
    {
        $jobs = DB::table('ai_jobs')->where('charged', '>', 0)->where('purpose', '<>', 'TUTOR')->when(! $all, fn ($q) => $q->where('user_id', $this->context->userId()))->count();

        return $all ? $jobs + DB::table('ai_credit_lots')->count() + DB::table('ai_credit_entries')->whereNull('job_id')->count() : $jobs;
    }

    /** Un docente avisa que necesita más. Mientras no le contesten, es el mismo pedido. */
    public function askForMore(?int $needed, string $name): void
    {
        $new = DB::table('ai_credit_requests')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $this->context->userId(), 'needed' => $needed]);
        $new > 0 && event(new CreditNews("$name pide créditos de IA", $needed === null ? 'Pide más para crear contenido.' : 'Necesita '.CreditProblem::credits($needed).' para lo que quiere crear.', 'ai-asked:'.$this->context->userId().':'.now()->getTimestamp()));
    }

    public function answerRequest(string $id): void
    {
        DB::table('ai_credit_requests')->where('id', $id)->whereNull('closed_at')->update(['closed_at' => now()]);
    }

    /** @param non-empty-array<'low_balance'|'teacher_limit'|'student_on'|'student_limit', int|bool> $values */
    public function configure(array $values): void
    {
        DB::table('ai_credit_settings')->upsert([['tenant_id' => $this->context->tenantId(), ...$values]], ['tenant_id'], array_keys($values));
    }

    /**
     * Los paquetes, con su precio, y las compras de la institución. Solo en la página del plan.
     *
     * @return array<string, mixed>
     */
    public function shop(): array
    {
        // Con su propia cuenta no hay nada que comprar: lo que tenga queda guardado para cuando la quite
        return $this->context->elevate(fn (): array => $this->provider->isOpen() && ! $this->accounts->isOwn() ? [
            'packs' => json_decode((string) DB::scalar('select app.ai_packs()'), true),
            'question' => json_decode((string) DB::scalar('select app.ai_tariff()'), true)['QUESTION'],
            'balance' => (int) DB::scalar('select app.ai_balance()'),
            'purchases' => DB::table('ai_credit_purchases')->orderByDesc('created_at')->get(['id', 'credits', 'amount', 'status', 'created_at', 'paid_at', 'note'])->map(fn (stdClass $p): array => [...(array) $p, 'amount' => (float) $p->amount])->all(),
        ] : ['packs' => [], 'question' => 1, 'balance' => 0, 'purchases' => []]);
    }

    /** @return string|null la compra, por confirmar. Nulo si ese paquete ya no se vende */
    public function buy(string $packId): ?string
    {
        $this->provider->isOpen() || throw CreditProblem::closed();
        $id = $this->context->elevate(fn (): mixed => DB::scalar('select app.ai_buy(?)', [$packId]));

        return is_string($id) ? $id : null;
    }
}
