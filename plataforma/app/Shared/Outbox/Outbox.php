<?php

declare(strict_types=1);

namespace App\Shared\Outbox;

use App\Shared\Tenancy\TenantContext;
use DateTimeInterface;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * Lo que sale de la plataforma (correos) se anota en la misma transacción que lo causa y se envía después.
 * Si la transacción se revierte, no sale nada; si el correo falla, se reintenta.
 */
final readonly class Outbox
{
    public function __construct(private TenantContext $context) {}

    /**
     * @param  array<string, array<string, mixed>>  $events  contenido de cada encargo, por su clave única
     * @param  DateTimeInterface|null  $at  desde cuándo puede salir; null: ya
     */
    public function add(string $topic, array $events, ?DateTimeInterface $at = null): void
    {
        if ($events === []) {
            return;
        }

        $rows = [];
        foreach ($events as $key => $payload) {
            $rows[] = [
                'tenant_id' => $this->context->tenantId(),
                'topic' => $topic,
                'dedupe_key' => $key,
                // Cifrado: un enlace de ingreso no puede quedar legible en la base ni en un respaldo.
                'payload' => json_encode(['sealed' => Crypt::encryptString(json_encode($payload, JSON_THROW_ON_ERROR))], JSON_THROW_ON_ERROR),
                'available_at' => $at ?? now(),
            ];
        }

        $this->context->elevate(function () use ($rows): void {
            foreach (array_chunk($rows, 500) as $chunk) {
                DB::table('outbox_events')->insertOrIgnore($chunk);
            }
        });

        DB::afterCommit(fn () => DeliverOutbox::dispatch());
    }
}
