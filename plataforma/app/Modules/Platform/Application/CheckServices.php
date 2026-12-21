<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Domain\ServiceStatus;
use Illuminate\Support\Facades\Log;
use Throwable;

final readonly class CheckServices
{
    /** @param iterable<ServiceProbe> $probes */
    public function __construct(private iterable $probes) {}

    /** @return list<ServiceStatus> */
    public function __invoke(): array
    {
        $result = [];

        foreach ($this->probes as $probe) {
            try {
                $ok = $probe->check();
            } catch (Throwable $e) {
                // El motivo va al registro del servidor; la respuesta pública solo dice que falló.
                Log::warning('Servicio sin respuesta', ['service' => $probe->code(), 'error' => $e->getMessage()]);
                $ok = false;
            }

            $result[] = new ServiceStatus($probe->code(), $ok);
        }

        return $result;
    }
}
