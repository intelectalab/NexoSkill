<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** La lista lleva a cursos que se pagan por partes: entrando así se abren enteros, y eso se dice antes. */
final class ListEntersFree extends RuntimeException
{
    /** @param list<string> $courses */
    public function __construct(public readonly array $courses)
    {
        parent::__construct(implode(', ', array_map(fn (string $c): string => "«{$c}»", $courses)).(count($courses) === 1 ? ' se vende' : ' se venden').' por módulos o en cuotas. Quien entre con esta lista tendrá todo abierto sin pagar.');
    }

    public function report(): bool
    {
        return true;
    }

    public function render(): JsonResponse
    {
        return new JsonResponse(['code' => 'ENTERS_FREE', 'message' => $this->getMessage()], 409);
    }
}
