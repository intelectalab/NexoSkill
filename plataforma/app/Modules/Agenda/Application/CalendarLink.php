<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\OnBehalfOf;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** El enlace secreto con el que cada quien ve su calendario en Google, Outlook o Apple. Uno por persona. */
final readonly class CalendarLink
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private OnBehalfOf $behalf, private Calendar $calendar) {}

    public function token(): ?string
    {
        $saved = DB::table('calendar_links')->where('user_id', $this->person->id())->value('token_encrypted');

        return is_string($saved) ? Crypt::decryptString($saved) : null;
    }

    /** Uno nuevo: el anterior deja de servir. */
    public function renew(): string
    {
        $token = Str::random(48);
        DB::table('calendar_links')->upsert(['tenant_id' => $this->context->tenantId(), 'user_id' => $this->person->id(), 'token_hash' => hash('sha256', $token), 'token_encrypted' => Crypt::encryptString($token), 'created_at' => now()],
            ['tenant_id', 'user_id'], ['token_hash', 'token_encrypted', 'created_at']);

        return $token;
    }

    public function remove(): void
    {
        DB::table('calendar_links')->where('user_id', $this->person->id())->delete();
    }

    /** El calendario de su dueño, de un mes atrás a un año adelante. Null si el enlace no sirve. */
    public function feed(string $token, string $home): ?string
    {
        $owner = $this->context->elevate(fn (): mixed => DB::table('calendar_links')->where('token_hash', hash('sha256', $token))->value('user_id'));
        if (! is_string($owner)) {
            return null;
        }
        $entries = $this->behalf->runWithEachRole($owner, fn (): array => $this->calendar->between(CarbonImmutable::now()->subMonth(), CarbonImmutable::now()->addYear()));

        // Lo que ve con sus dos roles, como lo que es de todos, va una sola vez
        return $entries === null ? null : CalendarFile::write(array_values(array_column(array_map(fn (array $e): array => ["{$e['kind']}|{$e['id']}", $e], array_merge(...$entries)), 1, 0)), $home);
    }
}
