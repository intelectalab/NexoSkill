<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use Illuminate\Validation\ValidationException;

/**
 * Cartas de dos lados: cada uno lleva texto, una imagen de la biblioteca o las dos cosas. Las imágenes van aparte, en
 * «pictures», y solo si las hay: una carta de puro texto se guarda como siempre. Lo que suena o se mueve va en «media».
 */
trait Faces
{
    use Clues;

    /**
     * @param  array<string, mixed>  $content
     * @param  string  $list  «pairs» o «cards»
     * @param  array{string, string}  $sides  cómo se llama cada lado
     * @param  array{few: string, side: string}  $say
     * @return list<array<string, mixed>>
     */
    private static function readFaces(array $content, string $list, array $sides, int $most, int $letters, array $say): array
    {
        $rules = [$list => ['required', 'array', 'list', 'min:3', "max:$most"], "$list.*" => ['array'], "$list.*.pictures" => ['nullable', 'array'], "$list.*.media" => ['nullable', 'array']];
        $messages = ["$list.*" => $say['few']];
        foreach ($sides as $side) {
            $rules = [...$rules, "$list.*.$side" => ['nullable', 'string', "max:$letters"], "$list.*.pictures.$side" => ['nullable', 'array'], ...self::pictureRules("$list.*.pictures.$side.image")];
            $messages["$list.*.$side.*"] = $say['side'];
        }

        $rows = $errors = [];
        foreach (array_values(self::check($content, $rules, $messages)[$list]) as $i => $raw) {
            $row = $pictures = $clips = [];
            foreach ($sides as $side) {
                $row[$side] = self::text($raw[$side] ?? null);
                $image = self::picture($raw['pictures'][$side]['image'] ?? null);
                $clip = array_diff_key(self::media($raw['media'][$side] ?? null, "$list.$i.media.$side"), ['image' => 1]);
                if ($clip !== []) {
                    $clips[$side] = $clip;
                }
                if ($image !== null) {
                    $pictures[$side] = ['image' => $image];
                } elseif ($row[$side] === '' && $clip === []) {
                    $errors["content.$list.$i.$side"] = $say['side'];
                }
            }
            $rows[] = [...$row, ...($pictures === [] ? [] : ['pictures' => $pictures]), ...($clips === [] ? [] : ['media' => $clips])];
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
        foreach ($rows as $i => $row) {
            $first = self::faceImage($row, $sides[0]);
            if ($first !== null && $first['id'] === (self::faceImage($row, $sides[1])['id'] ?? null)) {
                self::fail("$list.$i.{$sides[1]}", 'Los dos lados llevan la misma imagen. Cambia una.');
            }
        }

        return $rows;
    }

    /**
     * Lo que distingue a una carta de otra a la vista.
     *
     * @param  list<array<string, mixed>>  $rows
     * @return list<string>
     */
    private static function looks(array $rows, string $side): array
    {
        return array_map(fn (array $row): string => self::chipLook(['text' => $row[$side], 'media' => $row['media'][$side] ?? []])."\0".(self::faceImage($row, $side)['id'] ?? ''), $rows);
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return array{pictures?: true} para que el tablero se arme desde el inicio con sitio para ellas. No dice en cuáles
     */
    private static function withPictures(array $rows): array
    {
        return array_filter(array_column($rows, 'pictures')) === [] ? [] : ['pictures' => true];
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array{id: string, ratio: float}|null
     */
    private static function faceImage(array $row, string $side): ?array
    {
        return $row['pictures'][$side]['image'] ?? null;
    }

    /**
     * Lo que suena o se mueve en un lado, sin el nombre del archivo.
     *
     * @param  array<string, mixed>  $row
     * @return array{media?: array<string, mixed>}
     */
    private static function faceClip(array $row, string $side): array
    {
        return self::shownMedia(isset($row['media'][$side]) ? ['media' => $row['media'][$side]] : []);
    }

    /**
     * Las mismas filas, con las imágenes al tamaño en que se ve una carta.
     *
     * @param  list<array<string, mixed>>  $rows
     * @return list<array<string, mixed>>
     */
    private static function smallFaces(array $rows): array
    {
        return array_map(fn (array $row): array => isset($row['pictures'])
            ? [...$row, 'pictures' => array_map(fn (array $p): array => ['image' => self::small($p['image'])], $row['pictures'])] : $row, $rows);
    }

    /**
     * @param  array<string, mixed>  $image
     * @return array<string, mixed>
     */
    private static function small(array $image): array
    {
        return [...$image, 'small' => true];
    }
}
