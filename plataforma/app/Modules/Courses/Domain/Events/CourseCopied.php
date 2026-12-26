<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Un curso nuevo que empieza desde otro. Cada módulo copia lo suyo, en la misma transacción. */
final readonly class CourseCopied
{
    /**
     * @param  array<string, string>  $questions  la copia de cada pregunta de su banco
     * @param  array<string, string>  $topics  la copia de cada tema de su banco
     * @param  int  $days  cuántos días se corren las fechas
     */
    public function __construct(public string $from, public string $to, public array $questions = [], public array $topics = [], public int $days = 0) {}
}
