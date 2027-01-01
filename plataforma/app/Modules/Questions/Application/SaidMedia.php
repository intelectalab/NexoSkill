<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Shared\Text\Marks;
use Closure;
use Illuminate\Support\Arr;
use Illuminate\Validation\ValidationException;

/**
 * Los audios, videos e imágenes de las retroalimentaciones y las pistas. Van dentro del texto, con las marcas de siempre: aquí
 * se comprueba que lo subido sea de esta institución y no pese demasiado. Lo enlazado no se guarda ni pesa.
 */
final readonly class SaidMedia
{
    /** Lo que puede pesar lo subido de una sola retroalimentación, en MB. Con más, nadie la termina. */
    public const int MEGABYTES = 20;

    public function __construct(private TextFiles $files) {}

    /**
     * @param  array<string, mixed>  $data  lo que envió el formulario
     *
     * @throws ValidationException en el campo donde está
     */
    public function check(array $data): void
    {
        $texts = array_map(Marks::files(...), self::texts($data));
        $sizes = $this->files->sizes(array_values(array_unique(array_merge(...array_values($texts)))));
        $problems = [];
        foreach ($texts as $field => $ids) {
            $weight = array_sum(array_intersect_key($sizes, array_flip($ids)));
            if (array_diff($ids, array_keys($sizes)) !== []) {
                $problems[$field] = 'Un audio, video o imagen de esta retroalimentación ya no está. Quítalo y agrégalo otra vez.';
            } elseif ($weight > self::MEGABYTES * 1024 * 1024) {
                $problems[$field] = 'Lo que subiste a esta retroalimentación pesa '.number_format($weight / 1024 / 1024, 1, ',', '').' MB y puede llevar hasta '.self::MEGABYTES.'. Quita algo o enlázalo: así no ocupa tu espacio.';
            }
        }
        if ($problems !== []) {
            throw ValidationException::withMessages($problems);
        }
    }

    /**
     * Quita lo que nombra un archivo que no está aquí: en una hoja de otra institución no viaja.
     *
     * @template T of array<string, mixed>
     *
     * @param  T  $data
     * @param  list<string>  $coming  los que sí vienen y todavía no se guardan
     * @return array{T, bool} y si quitó algo
     */
    public function without(array $data, array $coming): array
    {
        $ids = array_values(array_unique(array_merge(...array_values(array_map(Marks::files(...), self::texts($data))))));
        $lost = array_diff($ids, $coming, array_keys($this->files->sizes($ids)));
        if ($lost === []) {
            return [$data, false];
        }

        /** @var T $clean */
        $clean = self::each($data, function (string $text) use ($lost): string {
            foreach (Marks::embeds($text) as $line) {
                if (array_intersect(Marks::files($line), $lost) !== []) {
                    $text = str_replace($line, '', $text);
                }
            }

            return trim((string) preg_replace('/\n{3,}/', "\n\n", $text));
        });

        return [$clean, true];
    }

    /**
     * Cada archivo subido que nombran, con su contenido. Null si falta alguno.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, array{name: string, bytes: string}>|null por su identificador
     */
    public function contents(array $data): ?array
    {
        $out = [];
        foreach (self::texts($data) as $text) {
            foreach (Marks::files($text) as $id) {
                $file = $out[$id] ?? $this->files->content($id);
                if ($file === null) {
                    return null;
                }
                $out[$id] = $file;
            }
        }

        return $out;
    }

    /** Guarda aquí uno que venía en el archivo. */
    public function keep(string $bytes, string $name): string
    {
        return $this->files->keep($bytes, $name);
    }

    /**
     * Cambia los textos que llevan archivos o enlaces; lo demás queda igual.
     *
     * @param  array<array-key, mixed>  $data
     * @param  Closure(string): string  $change
     * @return array<array-key, mixed>
     */
    public static function each(array $data, Closure $change): array
    {
        return array_map(fn (mixed $value): mixed => match (true) {
            is_array($value) => self::each($value, $change),
            is_string($value) && Marks::embeds($value) !== [] => $change($value),
            default => $value,
        }, $data);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, string> los que llevan algo, por su campo en el formulario
     */
    public static function texts(array $data): array
    {
        return array_filter(array_filter(Arr::dot(array_intersect_key($data, ['explanation' => 1, 'hint' => 1, 'content' => 1])), is_string(...)), fn (string $text): bool => Marks::embeds($text) !== []);
    }
}
