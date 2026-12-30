<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

/** Lo que el docente eligió al traer preguntas. */
final readonly class Wanted
{
    /**
     * @param  int|null  $level  para las que no lo traen. Null: se quedan sin nivel
     * @param  string  $unit  la categoría madre de las nuevas que no la traen. Vacía: van sueltas
     * @param  string|null  $topicId  una categoría del banco para todas. Null: la que traiga cada una
     * @param  string  $topic  la categoría de las que no la traen
     * @param  array<string, array{title?: string, topic?: string}>  $places  las nuevas que se cambian: por su camino, con otro nombre o a una que ya está
     * @param  bool  $publish  quedan listas para usarse
     * @param  string  $repeated  skip, replace o keep
     * @param  string  $source  el nombre del archivo: es la fuente de sus imágenes
     * @param  list<int>  $caseFor  a cuáles pertenece el caso que faltaba
     * @param  list<int>  $openings  a cuáles se les agrega el «¿» que faltaba
     * @param  bool  $byAi  las escribió la IA, y quien las guarda las leyó
     */
    public function __construct(
        public bool $save = false,
        public ?int $level = null,
        public string $unit = '',
        public ?string $topicId = null,
        public string $topic = 'Importadas',
        public string $repeated = 'skip',
        public string $source = '',
        public string $imageAuthor = '',
        public string $imageLicense = '',
        public string $case = '',
        public array $caseFor = [],
        public array $openings = [],
        public bool $byAi = false,
        public array $places = [],
        public bool $publish = false,
    ) {}
}
