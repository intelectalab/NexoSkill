<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Charge;
use App\Modules\Sales\Domain\ChargeResult;
use App\Modules\Sales\Domain\GatewayUnavailable;
use App\Modules\Sales\Domain\Money;
use App\Modules\Sales\Domain\OnlineGateway;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** El pago con tarjeta o Yape dentro de la plataforma, con la cuenta de cada institución. */
final readonly class OnlinePayments
{
    /** En céntimos. Fuera de esto la comprobación del banco no funciona. */
    private const int LEAST = 300;

    private const int MOST = 999900;

    public function __construct(private TenantContext $context, private OnlineGateway $gateway, private Orders $orders, private MonthlyFees $monthly, private StudentDirectory $people, private AuditTrail $audit) {}

    /** @return array{public_key: string, secret_last: string, live: bool, connected_at: string}|null lo que ve la institución: nunca la llave privada */
    public function connection(): ?array
    {
        $account = $this->account();

        return $account === null ? null : ['public_key' => $account->public_key, 'secret_last' => $account->secret_last, 'live' => $account->is_live, 'connected_at' => $account->connected_at];
    }

    public function connect(string $publicKey, string $secret): void
    {
        if (self::isLive($publicKey) !== self::isLive($secret)) {
            throw ValidationException::withMessages(['secret_key' => 'Una llave es de prueba y la otra es real. Copia las dos del mismo sitio.']);
        }
        try {
            if (! $this->gateway->accepts($secret)) {
                throw ValidationException::withMessages(['secret_key' => 'Culqi no reconoce esta llave privada. Cópiala otra vez de tu CulqiPanel.']);
            }
        } catch (GatewayUnavailable $e) {
            report($e);
            throw ValidationException::withMessages(['secret_key' => 'Culqi no responde. Intenta otra vez en unos minutos.']);
        }
        $this->context->elevate(fn () => DB::transaction(function () use ($publicKey, $secret): void {
            if ($this->account()?->public_key !== $publicKey) {
                $this->nothingPending();
            }
            $row = ['public_key' => $publicKey, 'secret_enc' => Crypt::encryptString($secret), 'secret_last' => substr($secret, -4), 'is_live' => self::isLive($secret), 'connected_at' => now()];
            DB::table('online_gateways')->upsert([['tenant_id' => $this->context->tenantId(), ...$row]], ['tenant_id'], array_keys($row));
            $this->audit->note($row['is_live'] ? 'sale.online_connected' : 'sale.online_tested', 'institution', $this->context->tenantId());
        }));
    }

    public function disconnect(): void
    {
        $this->context->elevate(fn () => DB::transaction(function (): void {
            $this->nothingPending();
            DB::table('online_gateways')->where('tenant_id', $this->context->tenantId())->delete() > 0 && $this->audit->note('sale.online_disconnected', 'institution', $this->context->tenantId());
        }));
    }

    /** Si hoy se puede pagar en línea. Con llaves de prueba, no: nadie entra a un curso con una tarjeta de mentira. */
    public function isOpen(): bool
    {
        return (bool) $this->account()?->is_live;
    }

    public static function covers(string $total): bool
    {
        $cents = Money::cents($total);

        return $cents >= self::LEAST && $cents <= self::MOST;
    }

    /** @return array{public_key: string, cents: int, total: string, title: string, number: int, course_id: string|null, plan: bool, email: string, first_name: string, last_name: string} lo que necesita el formulario de la pasarela */
    public function form(string $orderId, int $parts = 1): array
    {
        $order = $this->orders->payable($orderId, $parts);

        return [...$this->start($order['total'], $order['title'], $order['student_id']), 'number' => $order['number'], 'course_id' => $order['course_id'], 'plan' => $order['plan']];
    }

    /** @return array{public_key: string, cents: int, total: string, title: string, email: string, first_name: string, last_name: string} lo mismo, para un mes de ese alumno */
    public function monthlyForm(string $chargeId, string $studentId, string $payerId): array
    {
        $charge = $this->monthly->payable($chargeId, $studentId);

        return $this->start($charge['total'], $charge['title'], $payerId);
    }

    /** @param array<string, string> $challenge */
    public function pay(string $orderId, string $sourceId, string $email, ?string $deviceId, array $challenge, int $parts = 1): ChargeResult
    {
        $form = $this->form($orderId, $parts);

        return $this->charge($form, "Orden {$form['number']}: {$form['title']}", ['order_id' => $orderId, 'parts' => $parts], fn () => $this->orders->hold($orderId), $sourceId, $email, $deviceId, $challenge);
    }

    /** @param array<string, string> $challenge */
    public function payMonthly(string $chargeId, string $studentId, string $payerId, string $sourceId, string $email, ?string $deviceId, array $challenge): ChargeResult
    {
        $form = $this->monthlyForm($chargeId, $studentId, $payerId);

        return $this->charge($form, $form['title'], ['monthly_id' => $chargeId], fn () => $this->monthly->hold($chargeId), $sourceId, $email, $deviceId, $challenge);
    }

    /**
     * Un cobro de mentira, para comprobar la conexión. No toca ninguna orden.
     *
     * @param  array<string, string>  $challenge
     */
    public function test(string $sourceId, string $email, ?string $deviceId, array $challenge): ChargeResult
    {
        $account = $this->account();
        abort_if($account === null || $account->is_live, 404);

        return $this->gateway->charge($this->secret($account), new Charge((string) Str::uuid(), self::LEAST, $email, $sourceId, 'Pago de prueba', deviceId: $deviceId, challenge: $challenge));
    }

    /** Pregunta por los cobros de los que no llegó la respuesta. */
    public function catchUp(): void
    {
        $account = $this->account();
        if ($account === null) {
            return;
        }
        // Dos minutos: lo que se está cobrando ahora mismo se resuelve solo
        $waiting = DB::table('online_payments')->where('status', 'SENT')->where('public_key', $account->public_key)->where('created_at', '<', now()->subMinutes(2))->orderBy('created_at')->limit(50)->get();
        foreach ($waiting as $p) {
            $found = $this->gateway->find($this->secret($account), new Charge((string) $p->id, Money::cents((string) $p->amount), (string) $p->email, (string) $p->source_id, ''));
            if ($found !== null) {
                $this->settle((string) $p->id, new ChargeResult('PAID', $found));
            } elseif (Carbon::parse((string) $p->created_at)->lt(now()->subMinutes(Orders::ONLINE_WAIT))) {
                $this->settle((string) $p->id, new ChargeResult('FAILED', message: 'No se cobró.'));
            }
        }
    }

    /** @return array{public_key: string, cents: int, total: string, title: string, email: string, first_name: string, last_name: string} */
    private function start(string $total, string $title, string $payerId): array
    {
        $account = $this->account();
        abort_unless($account !== null && $account->is_live && self::covers($total), 404);
        $who = $this->context->elevate(fn (): array => $this->people->describe([$payerId]))[$payerId] ?? null;

        return ['public_key' => $account->public_key, 'cents' => Money::cents($total), 'total' => $total, 'title' => $title, 'email' => $who['email'] ?? '', 'first_name' => $who['first_name'] ?? '', 'last_name' => $who['last_name'] ?? ''];
    }

    /**
     * @param  array{cents: int, total: string, first_name: string, last_name: string, ...}  $form
     * @param  array{order_id: string, parts: int}|array{monthly_id: string}  $of
     * @param  \Closure(): void  $hold
     * @param  array<string, string>  $challenge
     */
    private function charge(array $form, string $about, array $of, \Closure $hold, string $sourceId, string $email, ?string $deviceId, array $challenge): ChargeResult
    {
        $account = $this->account() ?? abort(404);
        $id = (string) Str::uuid();
        // Queda escrito y confirmado en la base antes de pedir el cobro
        $this->context->elevate(fn () => DB::transaction(function () use ($id, $of, $hold, $form, $account, $sourceId, $email): void {
            $hold();
            DB::table('online_payments')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), ...$of, 'amount' => $form['total'], 'public_key' => $account->public_key, 'source_id' => $sourceId, 'email' => $email]);
        }));
        $result = $this->gateway->charge($this->secret($account), new Charge($id, $form['cents'], $email, $sourceId, $about, $form['first_name'], $form['last_name'], $deviceId, $challenge));
        $this->settle($id, $result);

        return $result;
    }

    private function settle(string $id, ChargeResult $result): void
    {
        if ($result->status === 'UNKNOWN') {
            return;
        }
        $this->context->elevate(fn () => DB::transaction(function () use ($id, $result): void {
            $payment = DB::table('online_payments')->where('id', $id)->where('status', 'SENT')->lockForUpdate()->first(['order_id', 'monthly_id', 'parts']);
            if ($payment === null) {
                return;
            }
            DB::table('online_payments')->where('id', $id)->update(['status' => $result->status, 'charge_id' => $result->chargeId, 'detail' => $result->message, 'settled_at' => now()]);
            if ($result->status !== 'PAID') {
                return;
            }
            $payment->monthly_id === null ? $this->orders->paidOnline((string) $payment->order_id, (string) $result->chargeId, (int) $payment->parts) : $this->monthly->paidOnline((string) $payment->monthly_id, (string) $result->chargeId);
        }));
    }

    /** Con otra cuenta no se podría preguntar por un cobro que está en camino. Al día siguiente ya no espera. */
    private function nothingPending(): void
    {
        if (DB::table('online_payments')->where('status', 'SENT')->where('created_at', '>', now()->subDay())->exists()) {
            throw ValidationException::withMessages(['public_key' => 'Hay un pago que todavía se está comprobando. Intenta otra vez en unos minutos.']);
        }
    }

    /** @return (stdClass&object{public_key: string, secret_enc: string, secret_last: string, is_live: bool, connected_at: string})|null */
    private function account(): ?stdClass
    {
        /** @var (stdClass&object{public_key: string, secret_enc: string, secret_last: string, is_live: bool, connected_at: string})|null */
        return $this->context->elevate(fn (): ?stdClass => DB::table('online_gateways')->first());
    }

    /** @param stdClass&object{secret_enc: string} $account */
    private function secret(stdClass $account): string
    {
        return Crypt::decryptString($account->secret_enc);
    }

    private static function isLive(string $key): bool
    {
        return str_contains(substr($key, 0, 8), '_live_');
    }
}
