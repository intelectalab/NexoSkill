<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Files\UnreadableFile;

/** Preguntas en un texto, pegado o de un archivo .txt. Reconoce solo si es formato fácil, Aiken, GIFT o el propio de NexoSkill. */
final class QuestionText
{
    public const string NO_REASON = 'No traía retroalimentación. Si quieres, escribe por qué es esa la respuesta.';

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function read(string $bytes): array
    {
        $text = self::decoded($bytes);
        if (NativeFile::looksLike($text)) {
            return NativeFile::read($text);
        }
        $people = false;
        $text = PeopleList::without($text, $people);
        $found = Gift::looksLike($text) ? Gift::read($text) : EasyText::read($text);

        return $people ? self::warned($found) : $found;
    }

    /**
     * @param  list<Found>  $found
     * @return list<Found> con el aviso de que había datos de personas
     *
     * @throws UnreadableFile
     */
    public static function warned(array $found): array
    {
        if ($found === []) {
            throw new UnreadableFile(PeopleList::ONLY);
        }

        return [$found[0]->with(['notes' => [...$found[0]->notes, PeopleList::NOTE]]), ...array_slice($found, 1)];
    }

    /** Un .txt de Windows puede venir en UTF-8, con o sin marca inicial, en UTF-16 o en Windows-1252. */
    private static function decoded(string $bytes): string
    {
        $text = match (true) {
            str_starts_with($bytes, "\xEF\xBB\xBF") => substr($bytes, 3),
            str_starts_with($bytes, "\xFF\xFE") => (string) mb_convert_encoding(substr($bytes, 2), 'UTF-8', 'UTF-16LE'),
            str_starts_with($bytes, "\xFE\xFF") => (string) mb_convert_encoding(substr($bytes, 2), 'UTF-8', 'UTF-16BE'),
            default => $bytes,
        };
        if (! mb_check_encoding($text, 'UTF-8')) {
            $text = (string) mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        }

        return (string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', str_replace(["\r\n", "\r"], "\n", $text));
    }
}
