<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\Signups;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** En segundo plano: la respuesta no puede delatar, ni por lo que tarda, si el correo ya tenía una cuenta. */
final class PrepareSignup implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    /**
     * @param  'INSTITUTION'|'TEACHER'  $kind
     * @param  array<string, string|null>  $data
     */
    public function __construct(private readonly string $kind, private readonly string $email, private readonly array $data, private readonly string $terms) {}

    public function handle(Signups $signups): void
    {
        $signups->ask($this->kind, $this->email, $this->data, $this->terms);
    }
}
