<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Questions\Application\SaidMedia;
use App\Modules\Questions\Domain\KindCatalog;
use App\Shared\Files\UnreadableFile;
use Illuminate\Support\Str;
use JsonException;

/**
 * El formato propio: un JSON con todo lo que guarda una pregunta, para llevarla a otra institución y que vuelva igual.
 * Sirve para cualquier tipo, porque el contenido es el del formulario de cada uno. Las imágenes y los audios van dentro, en
 * «files», y cada pregunta los nombra: aquí no entra ningún identificador de otra institución.
 *
 * Lo escribe cualquiera, a mano o con una IA: nada de lo que trae se cree hasta que lo comprueba el tipo de la pregunta.
 *
 * @phpstan-import-type Picture from Found
 */
final class NativeFile
{
    public const string FORMAT = 'nexoskill-preguntas';

    /** Sube cuando un archivo nuevo ya no lo entienda una plataforma anterior. */
    public const int VERSION = 1;

    /** Una pregunta de verdad no pasa de ocho niveles. */
    private const int DEPTH = 32;

    /** Datos en todo el archivo: 500 preguntas, a 600 cada una. Con más, abrirlo gastaría la memoria. */
    private const int VALUES = 300000;

    private const int AUDIO_BYTES = 15 * 1024 * 1024;

    private const int PIXELS = 25_000_000;

    /** @var array<string, Picture|null> las ya abiertas, por su nombre; nulo: no se puede abrir */
    private array $pictures = [];

    /** @param array<string, mixed> $files */
    private function __construct(private readonly array $files) {}

    public static function looksLike(string $text): bool
    {
        return preg_match('/^\s*(?:```\w*\s*)?(?:\{\s*"|\[\s*\{)/', $text) === 1 && str_contains($text, '"kind"');
    }

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function read(string $text): array
    {
        // Lo copiado de un chat viene entre comillas de código
        $text = (string) preg_replace(['/^\s*(?:\xEF\xBB\xBF)?(?:```\w*\s*)?/', '/\s*```\s*$/'], '', $text);
        if (substr_count($text, ',') + substr_count($text, '[') + substr_count($text, '{') > self::VALUES) {
            throw new UnreadableFile('El archivo trae demasiados datos. Divídelo en varios.');
        }
        // Una sola, o varias copiadas una debajo de otra. Dentro de un JSON no hay saltos de línea sueltos: ese hueco solo está entre dos
        if (preg_match('/\}\s*\n\s*\n\s*\{/', $text) === 1) {
            $text = '['.preg_replace('/\}\s*\n\s*\n\s*\{/', '},{', $text).']';
        }
        try {
            $data = json_decode($text, true, self::DEPTH, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new UnreadableFile('El archivo está mal escrito o incompleto. Si lo escribió una IA, pídele que lo repita entero.');
        }
        $data = is_array($data) && array_is_list($data) ? ['questions' => $data] : $data;
        $data = is_array($data) && is_string($data['kind'] ?? null) && ! isset($data['questions']) ? ['questions' => [$data]] : $data;
        if (! is_array($data) || ($data['format'] ?? self::FORMAT) !== self::FORMAT || ! is_array($data['questions'] ?? null)) {
            throw new UnreadableFile('No es un archivo de preguntas de NexoSkill.');
        }
        $version = $data['version'] ?? self::VERSION;
        if ($version !== self::VERSION) {
            throw new UnreadableFile(is_int($version) && $version > self::VERSION ? 'El archivo es de una versión más nueva de NexoSkill.' : 'No conocemos la versión de ese archivo.');
        }
        $questions = array_values($data['questions']);
        if (count($questions) > ImportQuestions::MAX) {
            throw new UnreadableFile('El archivo tiene más de '.ImportQuestions::MAX.' preguntas. Divídelo en varios.');
        }
        $file = new self(is_array($data['files'] ?? null) ? $data['files'] : []);
        unset($data);

        return array_map(fn (mixed $q, int $i): Found => $file->question($q, $i + 1), $questions, array_keys($questions));
    }

    private function question(mixed $q, int $number): Found
    {
        $q = is_array($q) ? self::clean($q) : [];
        $text = fn (string $field): string => is_string($q[$field] ?? null) ? $q[$field] : '';
        $content = is_array($q['content'] ?? null) ? $q['content'] : [];
        $kind = $text('kind');
        // Una sola afirmación se reconoce por lo que dice, no por «¿Verdadero o falso?»
        $only = $kind === 'tf' && is_array($content['statements'] ?? null) && count($content['statements']) === 1 ? $content['statements'][0]['text'] ?? null : null;
        $stem = is_string($only) ? $only : $text('stem');
        $name = Found::nameOf($stem) ?: 'Sin enunciado';
        // Como venía, para corregirla ahí mismo
        $written = json_encode($q, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        $written = strlen($written) > 8000 ? mb_substr($stem, 0, 4000) : $written;
        try {
            if (! in_array($kind, KindCatalog::codes(), true)) {
                throw new NotConverted($kind === '' ? 'No dice de qué tipo es: falta «kind».' : 'NexoSkill no tiene el tipo «'.Str::limit($kind, 40).'».');
            }
            $path = $this->path($q['category'] ?? []);
            $media = [];
            $audio = null;
            $clips = [];
            $content = $this->placed($content, $media, $audio, $clips);
            $figures = [];
            foreach (is_array($q['images'] ?? null) ? array_values($q['images']) : [] as $figure) {
                $figures[] = $this->picture($figure);
            }
            if (count($figures) > 4) {
                throw new NotConverted('Una pregunta admite hasta 4 imágenes.');
            }
            $level = $q['level'] ?? null;

            $said = [];
            $named = function (string $written) use (&$said): string {
                return (string) preg_replace_callback('/(?<=:)archivo-\d+(?=[\s|)])/', function (array $m) use (&$said): string {
                    $file = $this->audio($m[0], 'said');
                    $said[$file['id']] = $file;

                    return $file['id'];
                }, $written);
            };
            ['explanation' => $explanation, 'hint' => $hint, 'content' => $content] = SaidMedia::each(['explanation' => $text('explanation'), 'hint' => $text('hint'), 'content' => $content], $named);

            return new Found($number, $name, level: is_int($level) && $level >= 1 && $level <= 5 ? $level : null, data: [
                'kind' => $kind, 'stem' => $text('stem'), 'hint' => $hint, 'explanation' => $explanation, 'content' => $content,
                ...(trim($text('case')) === '' ? [] : ['case' => $text('case')]), ...(($q['exam_only'] ?? false) === true ? ['exam_only' => true] : []),
            ], before: $written, pictures: $figures, path: $path, native: true, media: $media, audio: $audio, clips: $clips, said: $said);
        } catch (NotConverted $e) {
            return new Found($number, $name, error: $e->getMessage(), before: $written, native: true);
        }
    }

    /**
     * @return list<string>
     *
     * @throws NotConverted
     */
    private function path(mixed $category): array
    {
        $names = array_values(array_filter(array_map(fn (mixed $n): string => is_string($n) ? Str::squish($n) : '', is_array($category) ? $category : [$category]), fn (string $n): bool => $n !== ''));
        if (count($names) > Banks::DEPTH || array_any($names, fn (string $n): bool => mb_strlen($n) > 150)) {
            throw new NotConverted('Las categorías admiten hasta '.Banks::DEPTH.' niveles y 150 letras cada una.');
        }

        return $names;
    }

    /**
     * Pone en cada imagen y audio un identificador de paso, hecho aquí. El de verdad lo recibe al guardarse.
     *
     * @param  array<array-key, mixed>  $data
     * @param  array<string, Picture>  $media
     * @param  array{id: string, name: string, bytes: string}|null  $audio
     * @param  array<string, array{id: string, name: string, bytes: string, video: bool}>  $clips
     * @return array<array-key, mixed>
     *
     * @throws NotConverted si nombra un archivo que no viene
     */
    private function placed(array $data, array &$media, ?array &$audio, array &$clips, bool $inClue = false): array
    {
        foreach ($data as $key => $value) {
            if ($key === 'image' && $value !== null) {
                $picture = $this->picture($value);
                $id = self::passing($picture['name']);
                $media[$id] = $picture;
                [$width, $height] = getimagesizefromstring($picture['bytes']) ?: [1, 1];
                $data[$key] = ['id' => $id, 'ratio' => max(0.001, round($width / max(1, $height), 3)), ...(is_string($value['say'] ?? null) ? ['say' => $value['say']] : [])];
            } elseif ($inClue && ($key === 'audio' || $key === 'video') && $value !== null) {
                // Uno de otro sitio va con su dirección: la comprueba el tipo
                if (! isset($value['url'])) {
                    $clip = [...$this->audio($value, $key), 'video' => $key === 'video'];
                    $clips[$clip['id']] = $clip;
                    $data[$key] = ['id' => $clip['id'], 'name' => $clip['name']];
                }
            } elseif ($key === 'audio' && $value !== null) {
                $audio = $this->audio($value);
                $data[$key] = ['id' => $audio['id'], 'name' => $audio['name']];
            } elseif (is_array($value)) {
                $data[$key] = $this->placed($value, $media, $audio, $clips, $inClue || $key === 'media');
            }
        }

        return $data;
    }

    /**
     * @return Picture
     *
     * @throws NotConverted
     */
    private function picture(mixed $named): array
    {
        [$name, $file] = $this->file($named, 'image', 'la imagen');
        if (! array_key_exists($name, $this->pictures)) {
            $this->pictures[$name] = self::opened($name, $file);
        }

        return $this->pictures[$name] ?? throw new NotConverted("La imagen «{$name}» no se puede abrir. Usa PNG, JPG o WebP.");
    }

    /**
     * @param  array<array-key, mixed>  $file
     * @return Picture|null
     */
    private static function opened(string $name, array $file): ?array
    {
        $bytes = is_string($file['data'] ?? null) ? base64_decode($file['data'], true) : false;
        $size = $bytes === false || $bytes === '' ? false : @getimagesizefromstring($bytes);
        // Se mira cuánto mide antes de abrirla: una chica que dice medir 50 000 px agotaría la memoria
        if ($bytes === false || $size === false || ! in_array($size['mime'], ['image/png', 'image/jpeg', 'image/webp'], true) || $size[0] * $size[1] > self::PIXELS || @imagecreatefromstring($bytes) === false) {
            return null;
        }
        $text = fn (string $field, int $most): string => is_string($file[$field] ?? null) ? mb_substr(Str::squish((string) self::plain($file[$field])), 0, $most) : '';
        $author = $text('author', 200);
        $license = $text('license', 20);
        $source = $text('source', 500);
        // A medias no vale: entonces lo dice quien la trae, como con cualquier otro archivo
        $known = $author !== '' && in_array($license, QuestionImages::LICENSES, true) && ($source !== '' || $license === 'OWN');
        $print = $file['print'] ?? null;

        return ['name' => $name, 'bytes' => $bytes, 'alt' => $text('alt', 300), ...($known ? ['about' => ['author' => $author, 'license' => $license, 'source' => $source]] : []),
            ...(is_string($print) && preg_match('/^[0-9a-f]{16}$/D', $print) === 1 ? ['print' => $print] : [])];
    }

    /**
     * @return array{id: string, name: string, bytes: string}
     *
     * @throws NotConverted
     */
    private function audio(mixed $named, string $type = 'audio'): array
    {
        $called = $type === 'said' ? 'archivo' : $type;
        [$name, $file] = $this->file($named, $type, "el $called");
        $bytes = is_string($file['data'] ?? null) ? base64_decode($file['data'], true) : false;
        if ($bytes === false || $bytes === '' || strlen($bytes) > self::AUDIO_BYTES) {
            throw new NotConverted("El $called «{$name}» no se puede abrir.");
        }
        $title = is_string($file['name'] ?? null) ? Str::squish((string) preg_replace('~[/\\\\]+~', ' ', (string) self::plain($file['name']))) : '';

        return ['id' => self::passing($name), 'name' => mb_substr($title, 0, 200), 'bytes' => $bytes];
    }

    /**
     * @return array{string, array<array-key, mixed>} su nombre y lo que hay en «files»
     *
     * @throws NotConverted
     */
    private function file(mixed $named, string $type, string $what): array
    {
        $name = is_array($named) ? $named['file'] ?? null : $named;
        $file = is_string($name) ? $this->files[$name] ?? null : null;
        if (! is_string($name) || ! is_array($file) || ($file['type'] ?? null) !== $type) {
            throw new NotConverted("No viene en el archivo $what".(is_string($name) ? ' «'.Str::limit($name, 40).'»' : '').'.');
        }

        return [Str::limit($name, 100, ''), $file];
    }

    private static function passing(string $name): string
    {
        $h = hash('sha256', $name);

        return substr($h, 0, 8).'-'.substr($h, 8, 4).'-5'.substr($h, 13, 3).'-8'.substr($h, 17, 3).'-'.substr($h, 20, 12);
    }

    /**
     * Sin caracteres invisibles, que la base no guarda.
     *
     * @param  array<array-key, mixed>  $data
     * @return array<array-key, mixed>
     */
    private static function clean(array $data): array
    {
        return array_map(fn (mixed $v): mixed => is_array($v) ? self::clean($v) : self::plain($v), $data);
    }

    private static function plain(mixed $value): mixed
    {
        return is_string($value) ? (string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', str_replace(["\r\n", "\r"], "\n", $value)) : $value;
    }
}
