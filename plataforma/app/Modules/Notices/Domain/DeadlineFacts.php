<?php

declare(strict_types=1);

namespace App\Modules\Notices\Domain;

use DateTimeImmutable;

/** Lo que se sabe de algo que está por cerrar y de esta persona. Lo que no se sabe va en null y el aviso no lo menciona. */
final readonly class DeadlineFacts
{
    /**
     * @param  'TASK'|'QUIZ'|'OTHER'  $kind
     * @param  DateTimeImmutable  $due  en la hora de la institución, ya con su prórroga
     * @param  int|null  $done  preguntas respondidas; en una tarea, 1 si tiene un borrador
     * @param  int|null  $minutes  mediana de lo que tardaron sus compañeros; null si son menos de cinco
     * @param  string|null  $weakTopic  tema de este curso que esta persona tiene por repasar
     * @param  bool  $late  todavía se acepta después de la fecha
     * @param  bool  $penalty  y con descuento
     * @param  string|null  $child  de quién es, si se le escribe a su familia
     */
    public function __construct(
        public string $kind,
        public string $title,
        public string $course,
        public DateTimeImmutable $due,
        public ?int $done = null,
        public ?int $total = null,
        public ?int $minutes = null,
        public ?string $weakTopic = null,
        public bool $late = false,
        public bool $penalty = true,
        public ?string $child = null,
    ) {}
}
