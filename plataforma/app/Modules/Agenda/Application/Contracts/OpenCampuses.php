<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

/** Los locales que atienden, para mostrarlos a cualquiera. */
interface OpenCampuses
{
    /** @return list<array{name: string, address: string|null}> */
    public function all(): array;
}
