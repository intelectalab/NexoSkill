<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/**
 * Una pista o una ficha que lleva imagen, audio o video, además de su texto o en lugar de él. Va aparte, en «media», y solo
 * si lo hay: una de puro texto se guarda como siempre. Un audio o un video está subido aquí («id») o en otro sitio («url»).
 */
trait Clues
{
    use Pictures;

    /** Con qué termina la dirección de un audio que se puede oír en la página. */
    private const string SOUND = '~^https://[^\s/?#]+/[^\s?#]+\.(?:mp3|m4a|aac|ogg|oga|opus|wav|webm)(?:[?#]\S*)?$~iD';

    private const string FILM = '~^https://(?:(?:(?:www|m|music)\.)?youtube(?:-nocookie)?\.com/\S+|youtu\.be/\S+|(?:www\.|player\.)?vimeo\.com/\S+|(?:iframe|player)\.mediadelivery\.net/\S+|[^\s/?#]+/[^\s?#]+\.(?:mp4|webm)(?:[?#]\S*)?)$~iD';

    private const string UUID = '/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iD';

    /**
     * @return array<string, mixed> vacío si no lleva nada
     */
    private static function media(mixed $raw, string $field): array
    {
        if (! is_array($raw)) {
            return [];
        }
        $out = [];
        $image = $raw['image'] ?? null;
        if (is_array($image) && isset($image['id'])) {
            if (! is_string($image['id']) || preg_match(self::UUID, $image['id']) !== 1 || ! is_numeric($image['ratio'] ?? 1) || ($image['ratio'] ?? 1) < 0.001 || ($image['ratio'] ?? 1) > 10000) {
                self::fail("$field.image", 'Elige otra vez la imagen.');
            }
            $say = self::text($image['say'] ?? null);
            if (mb_strlen($say) > 300) {
                self::fail("$field.image", 'Di qué se ve en hasta 300 letras.');
            }
            $out['image'] = [...(array) self::picture($image), ...($say === '' ? [] : ['say' => $say])];
        }
        foreach (['audio' => [self::SOUND, 'Sube el audio, o pega un enlace que termine en .mp3, .m4a, .ogg o .wav.'],
            'video' => [self::FILM, 'Sube el video, o pega un enlace de YouTube, Vimeo o Bunny, o uno que termine en .mp4.']] as $type => [$form, $say]) {
            $clip = $raw[$type] ?? null;
            if (! is_array($clip) || $clip === []) {
                continue;
            }
            $url = self::text($clip['url'] ?? null);
            $id = $clip['id'] ?? null;
            // Al volver del formulario, uno subido trae también su enlace de un rato
            $out[$type] = match (true) {
                is_string($id) && preg_match(self::UUID, $id) === 1 => ['id' => $id, 'name' => mb_substr(self::text($clip['name'] ?? null), 0, 200)],
                $id === null && mb_strlen($url) <= 1000 && preg_match($form, $url) === 1 => ['url' => $url],
                default => self::fail("$field.$type", $say),
            };
        }

        return $out;
    }

    /**
     * Lo que recibe el alumno: el nombre de un archivo se queda aquí, porque podría decir la respuesta.
     *
     * @param  array<string, mixed>  $row
     * @return array{media?: array<string, mixed>}
     */
    private static function shownMedia(array $row): array
    {
        return isset($row['media']) ? ['media' => array_map(fn (array $m): array => array_diff_key($m, ['name' => 1]), $row['media'])] : [];
    }

    /**
     * Una ficha: escrita sola, o con sus medios.
     *
     * @return array{text: string, media?: array<string, mixed>}
     */
    private static function piece(mixed $raw, string $field, int $letters, string $say): array
    {
        $text = self::text(is_array($raw) ? $raw['text'] ?? null : $raw);
        $media = self::media(is_array($raw) ? $raw['media'] ?? null : null, "$field.media");
        if (($text === '' && $media === []) || mb_strlen($text) > $letters) {
            self::fail($field, $say);
        }

        return ['text' => $text, ...($media === [] ? [] : ['media' => $media])];
    }

    /**
     * El camino de vuelta: una de puro texto vuelve como se escribió.
     *
     * @param  array<string, mixed>  $chip
     * @return string|array{text: string, media: array<string, mixed>}
     */
    private static function written(array $chip): string|array
    {
        return isset($chip['media']) ? ['text' => $chip['text'], 'media' => $chip['media']] : $chip['text'];
    }

    /**
     * @param  array<string, mixed>  $chip
     * @return array{id: string, text: string, media?: array<string, mixed>}
     */
    private static function chip(array $chip): array
    {
        return ['id' => $chip['id'], 'text' => $chip['text'], ...self::shownMedia($chip)];
    }

    /**
     * Las reglas de una lista de fichas: mientras todas sean texto, las de siempre.
     *
     * @param  array<array-key, mixed>  $list
     * @param  list<string>  $usual
     * @return list<string>
     */
    private static function pieceRules(array $list, array $usual): array
    {
        return array_any($list, fn (mixed $one): bool => is_array($one)) ? ['required'] : $usual;
    }
}
