<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use Illuminate\Support\Str;

/**
 * Una pregunta que venía en un archivo o en un texto pegado: lista para guardar, o con el motivo por el que no se puede.
 *
 * @phpstan-type Data array{kind: string, stem: string, hint: string, explanation: string, content: array<array-key, mixed>, case?: string, exam_only?: bool}
 * @phpstan-type Picture array{name: string, bytes: string, alt: string, about?: array{author: string, license: string, source: string}, print?: string}
 */
final readonly class Found
{
    /**
     * @param  int  $number  la fila en Excel, o su lugar en el archivo
     * @param  string  $name  su enunciado, para reconocerla
     * @param  string  $topic  vacío si no lo traía
     * @param  string  $unit  la materia, si la traía
     * @param  int|null  $level  null si no lo traía
     * @param  Data|null  $data  null si no se puede traer
     * @param  list<string>  $notes  lo que conviene revisar antes de publicarla
     * @param  string  $before  cómo venía escrita, sin etiquetas
     * @param  list<string>  $kept  FORMULA, IMAGE, TABLE, UNIT o VARIABLES: lo que se conservó
     * @param  list<Picture>  $pictures  las del enunciado, en orden
     * @param  int|null  $line  en un texto, dónde está
     * @param  list<string>  $path  todas las categorías hasta la suya, si el archivo las trae una dentro de otra
     * @param  bool  $native  vino en el formato propio: su contenido puede ser de cualquier tipo y estar escrito a mano
     * @param  array<string, Picture>  $media  las imágenes de su contenido, por el identificador de paso que llevan ahí
     * @param  array{id: string, name: string, bytes: string}|null  $audio  el de su contenido
     * @param  array<string, array{id: string, name: string, bytes: string, video: bool}>  $clips  los audios y videos de sus pistas, por su identificador de paso
     * @param  array<string, array{id: string, name: string, bytes: string}>  $said  los archivos de sus retroalimentaciones, por el identificador de paso que llevan en el texto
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
        public string $before = '',
        public array $kept = [],
        public array $pictures = [],
        public ?int $line = null,
        public array $path = [],
        public bool $native = false,
        public array $media = [],
        public ?array $audio = null,
        public array $clips = [],
        public array $said = [],
    ) {}

    /** @param array<string, mixed> $changes por el nombre de cada dato */
    public function with(array $changes): self
    {
        return new self(...[...get_object_vars($this), ...$changes]);
    }

    /** El enunciado en un renglón. Si hay que cortarlo, sin dejar una fórmula por la mitad. */
    public static function nameOf(string $stem): string
    {
        $text = Str::squish((string) preg_replace(['/\[\[figura \d\]\]/', '/\*\*/', '/^\|.*\|$/m'], ' ', $stem));

        return mb_strlen($text) <= 300 ? $text : Str::limit(FormulaText::inside($text, fn (): string => '…'), 300);
    }
}
