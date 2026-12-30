<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use RuntimeException;

/** No hubo respuesta que sirva. Igual pudo costar: por eso lleva lo gastado. */
final class AiFailed extends RuntimeException
{
    /**
     * @param  bool  $refused  no quiso escribir sobre eso: intentarlo otra vez no cambia nada
     * @param  string|null  $say  lo que se le dice a quien lo pidió, si no basta con «no respondió bien»
     */
    public function __construct(string $why, public readonly ?Spent $spent = null, public readonly bool $refused = false, private readonly ?string $say = null)
    {
        parent::__construct($why);
    }

    public function said(): string
    {
        return $this->say ?? ($this->refused ? WriteQuestions::REFUSED : WriteQuestions::FAILED);
    }
}
