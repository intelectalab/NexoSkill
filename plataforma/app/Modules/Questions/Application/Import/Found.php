<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

/** Una pregunta que venía en un archivo: lista para guardar, o con el motivo por el que no se puede. */
final readonly class Found
{
    /**
     * @param  int  $number  la fila en Excel, o su lugar en el archivo de Moodle
     * @param  string  $name  con qué reconocerla
     * @param  string  $topic  vacío si no lo traía
     * @param  string  $unit  la materia, si la traía
     * @param  int|null  $level  null si no lo traía
     * @param  array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>}|null  $data  null si no se puede traer
     * @param  list<string>  $notes  lo que conviene revisar antes de publicarla
     */
    public function __construct(
        public int $number,
        public string $name,
        public string $topic = '',
        public string $unit = '',
        public ?int $level = null,
        public ?array $data = null,
        public array $notes = [],
        public string $error = '',
    ) {}
}
