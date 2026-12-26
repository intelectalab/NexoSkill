<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Domain\Role;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

/**
 * Quien crea su propia cuenta de alumno. Corre en segundo plano: la respuesta no puede delatar, ni por lo que tarda, si el
 * correo ya estaba. La cuenta sirve recién con el enlace que llega a ese correo; si es menor, con la autorización de su familia.
 */
final class SignUp implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    /** @param array<string, string> $data ya revisado */
    public function __construct(private readonly string $tenantId, private readonly array $data) {}

    public function handle(TenantContext $context, People $people, PersonAccess $access): void
    {
        $context->runForTenant($this->tenantId, function () use ($context, $people, $access): void {
            $known = fn (): bool => $context->elevate(fn (): bool => DB::table('users')->where('email', $this->data['email'])->exists());
            [$clean, $problems] = PersonRules::check($this->data, Role::Student);
            if ($problems === [] && ! $known()) {
                try {
                    $context->elevate(fn () => $people->create([PersonRules::toPerson($clean)], Role::Student, action: 'person.signed_up'));

                    return;
                } catch (UniqueConstraintViolationException) {
                    // Lo pidió dos veces a la vez: ya se creó
                }
            }
            $access->forgot($this->data['email']);
        });
    }
}
