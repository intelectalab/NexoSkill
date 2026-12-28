<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Files\SheetReader;

/** Quita de un examen los datos de quienes lo rindieron: el nombre en el encabezado y las listas con sus notas. */
final class PeopleList
{
    /** Va en las notas de una pregunta, y el importador la vuelve un aviso de todo el archivo. */
    public const string NOTE = 'Traía nombres o notas de personas. No se copiaron.';

    public const string ONLY = 'Parece una lista de alumnos o de notas: no se guardó nada de ella.';

    /** Dos palabras o más, con mayúscula: «Pérez de la Cruz, Ana». */
    private const string NAME = '\p{Lu}[\p{L}’\'-]+(?:,?\s+(?:(?:de|del|la|las|los|y)\s+)*\p{Lu}[\p{L}’\'.-]*){1,6}';

    private const string GRADE = '(?:AD|[ABC]|(?:[01]?\d|20)(?:[.,]\d{1,2})?)(?:\s*\/\s*\d{2,3})?';

    private const string CODE = '\d{7,10}';

    private const string BETWEEN = '[\s;|,·:-]+';

    /** ¿Son los títulos de una lista de personas con sus notas? */
    public static function titles(string ...$titles): bool
    {
        $has = fn (string $which): bool => array_any($titles, fn (string $t): bool => preg_match("/^(?:$which)$/", SheetReader::plain($t)) === 1);

        return $has('notas?( final)?|promedio( final)?|puntaje|calificacion') && $has('apellidos.*|nombres?( y apellidos)?|alumnos?|estudiantes?|participantes?');
    }

    /**
     * Cada renglón que se quita queda vacío: así los demás conservan su número.
     *
     * @param  bool  $found  si había algo que quitar
     */
    public static function without(string $text, bool &$found): string
    {
        $lines = explode("\n", $text);
        $name = self::NAME;
        for ($i = 0; $i < count($lines); $i++) {
            if (self::isHeader($lines[$i])) {
                [$lines[$i], $found] = ['', true];

                continue;
            }
            // Un código o DNI junto a un nombre no es parte de ninguna pregunta
            $rows = preg_match('/^\W*(?:\d{1,3}\W+)?(?:'.self::CODE.self::BETWEEN."$name|$name".self::BETWEEN.self::CODE.')\b/u', $lines[$i]) === 1 ? [$i] : self::listAt(array_values($lines), $i);
            foreach ($rows as $row) {
                [$lines[$row], $found] = ['', true];
            }
            $i = max([$i, ...$rows]);
        }

        return implode("\n", $lines);
    }

    /** «Alumno: Ana Pérez», «DNI: 12345678» o «Nota: 15». Con otra cosa detrás es parte de una pregunta. */
    private static function isHeader(string $line): bool
    {
        $line = trim($line, " \t*|");

        return preg_match('/^(?i:alumn[oa]|estudiante|participante|nombres?(?: y apellidos)?|apellidos(?: y nombres)?|nombre del (?:alumno|estudiante))\s*:\s*'.self::NAME.'(?:\s{2,}.*|\t.*|\s+(?i:nota|dni|c[oó]digo|grado|secci[oó]n|fecha)\b.*)?$/u', $line) === 1
            || preg_match('/^(?i:dni|c[oó]digo(?: del (?:alumno|estudiante))?)\s*:\s*\w?'.self::CODE.'\w?$/u', $line) === 1
            || preg_match('/^(?i:nota(?: final)?|calificaci[oó]n|puntaje obtenido)\s*:\s*'.self::GRADE.'$/u', $line) === 1;
    }

    /**
     * Una lista: sus títulos y, debajo, las filas con el nombre de alguien.
     *
     * @param  list<string>  $lines
     * @return list<int> los renglones que ocupa; ninguno si no empieza aquí
     */
    private static function listAt(array $lines, int $at): array
    {
        $title = trim($lines[$at], " \t|");
        $graded = self::titles(...(preg_split('/\s*[;|,·\t]\s*|\s{2,}/u', $title) ?: []));
        $named = preg_match('/^(?:n[°º.]*\W*)?(?:apellidos y nombres|nombres y apellidos|(?:lista|n[oó]mina|relaci[oó]n) de (?:alumnos|estudiantes|participantes))\W*$/iu', $title) === 1;
        if (! $graded && ! $named) {
            return [];
        }
        $rows = [$at];
        $people = 0;
        for ($i = $at + 1; $i < count($lines); $i++) {
            $line = trim($lines[$i], " \t|");
            $isRow = preg_match('/^(?:\d{1,3}\W+)?'.self::NAME.'(?:'.self::BETWEEN.'(?:'.self::GRADE.'|'.self::CODE.'))'.($graded ? '+' : '*').'$/u', $line) === 1;
            if (! $isRow && ($people > 0 || preg_match('/^[\s|:-]*$/', $line) !== 1)) {
                break;
            }
            $rows[] = $i;
            $people += (int) $isRow;
        }

        return $people > ($graded ? 0 : 1) ? $rows : [];
    }
}
