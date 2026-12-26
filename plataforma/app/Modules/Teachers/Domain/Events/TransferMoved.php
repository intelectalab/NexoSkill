<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Domain\Events;

/** Algo pasó con el traslado de unos cursos. Ocurre en la institución de quien recibe el aviso. */
final readonly class TransferMoved
{
    /**
     * @param  string|null  $personId  nulo: a la administración de la institución
     * @param  'ASKED'|'REJECTED'|'DONE'  $to
     * @param  bool  $personal  se le avisa en su cuenta personal
     */
    public function __construct(public string $id, public ?string $personId, public string $to, public bool $personal, public int $done = 0, public int $total = 0, public string $teacher = '') {}
}
