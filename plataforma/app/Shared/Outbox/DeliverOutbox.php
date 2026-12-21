<?php

declare(strict_types=1);

namespace App\Shared\Outbox;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/** Se encola al anotar un encargo, y cada minuto por si algo quedó atrás. Dos a la vez no repiten un envío. */
final class DeliverOutbox implements ShouldQueue
{
    use Queueable;

    private const int LAST_ATTEMPT = 8;

    public int $timeout = 50;

    public function handle(TenantContext $context): void
    {
        /** @var array<string, OutboxHandler> $handlers */
        $handlers = collect(app()->tagged(OutboxHandler::TAG))->keyBy(fn (OutboxHandler $h): string => $h->topic())->all();
        $until = now()->addSeconds(35);

        do {
            /** @var list<object{tenant_id: string, id: string}> $due */
            $due = DB::select('select tenant_id, id from app.outbox_due(50)');

            foreach ($due as $event) {
                $context->runForTenant($event->tenant_id, fn () => $this->deliver($context, $event->id, $handlers));
            }
        } while ($due !== [] && now()->lessThan($until));
    }

    /** @param array<string, OutboxHandler> $handlers */
    private function deliver(TenantContext $context, string $id, array $handlers): void
    {
        // Reclamarlo aplaza el siguiente intento: quien llegue a la vez ya no lo encuentra, y no queda
        // una transacción abierta mientras se espera al servidor de correo.
        /** @var object{topic: string, payload: string, attempts: int}|null $event */
        $event = $context->elevate(fn () => DB::selectOne(
            "update outbox_events set attempts = attempts + 1, available_at = now() + interval '1 minute' * power(2, attempts)
              where id = ? and dispatched_at is null and available_at <= now() and attempts < ? returning topic, payload, attempts",
            [$id, self::LAST_ATTEMPT],
        ));

        if ($event === null) {
            return;
        }

        try {
            /** @var array{sealed: string} $payload */
            $payload = json_decode($event->payload, true, flags: JSON_THROW_ON_ERROR);
            /** @var array<string, mixed> $content */
            $content = json_decode(Crypt::decryptString($payload['sealed']), true, flags: JSON_THROW_ON_ERROR);
            $handlers[$event->topic]->handle($content);
            $done = ['dispatched_at' => now(), 'payload' => '{}', 'last_error' => null];
        } catch (Throwable $e) {
            $done = ['last_error' => Str::limit($e->getMessage(), 300)];
            Log::log($event->attempts >= self::LAST_ATTEMPT ? 'error' : 'warning', 'Encargo sin entregar', ['id' => $id, 'topic' => $event->topic, 'attempt' => $event->attempts, 'error' => $done['last_error']]);
        }

        $context->elevate(fn () => DB::table('outbox_events')->where('id', $id)->update($done));
    }
}
