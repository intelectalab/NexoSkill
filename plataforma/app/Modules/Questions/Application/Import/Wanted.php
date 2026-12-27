<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

/** Lo que el docente eligió al traer preguntas. */
final readonly class Wanted
{
    /**
     * @param  int|null  $level  para las que no lo traen. Null: todavía no lo elige, y no se guarda
     * @param  string  $unit  la materia de los temas nuevos que no la traen
     * @param  string|null  $topicId  un tema del banco para todas. Null: el que traiga cada una
     * @param  string  $topic  el tema de las que no lo traen
     * @param  string  $repeated  skip, replace o keep
     * @param  string  $source  el nombre del archivo: es la fuente de sus imágenes
     * @param  list<int>  $caseFor  a cuáles pertenece el caso que faltaba
     * @param  list<int>  $openings  a cuáles se les agrega el «¿» que faltaba
     * @param  bool  $byAi  las escribió la IA, y quien las guarda las leyó
     */
    public function __construct(
        public bool $save = false,
        public ?int $level = null,
        public string $unit = 'Preguntas importadas',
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
    ) {}
}
