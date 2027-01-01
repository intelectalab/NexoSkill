<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Application\QuestionAudio;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Application\SaidMedia;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Las preguntas en el formato propio, con sus imágenes y audios dentro. Lo que lee está en NativeFile.
 *
 * @phpstan-import-type Version from Judge
 */
final readonly class NativeExport
{
    /** Lo que pesan sus imágenes y audios antes de seguir en otro archivo: en base64 crecen un tercio, y al traerlo caben 20 MB. */
    private const int BYTES = 11 * 1024 * 1024;

    private const array MEDIA = ['image', 'audio', 'video'];

    public function __construct(private ImageStore $images, private QuestionAudio $audios, private Banks $banks, private SaidMedia $said) {}

    /**
     * @param  Collection<int, stdClass>  $rows
     * @param  int  $from  desde cuál: un banco grande sale en varios archivos, y así cada uno se puede volver a traer
     * @return array{name: string, text: string, count: int, left_out: array<string, int>, base64: bool, next: int|null}
     */
    public function __invoke(Collection $rows, int $from): array
    {
        $questions = $files = $left = $paths = [];
        $size = 0;
        $next = null;
        foreach ($rows->slice($from) as $i => $row) {
            if (count($questions) === ImportQuestions::MAX) {
                $next = $i;
                break;
            }
            $version = QuestionStore::decode($row);
            $own = $this->files($version);
            $weight = $own === null ? 0 : array_sum(array_map(fn (array $f): int => strlen($f['data']), array_diff_key($own, $files)));
            if ($own === null || $weight > self::BYTES) {
                $left[$version['kind']] = ($left[$version['kind']] ?? 0) + 1;

                continue;
            }
            if ($size + $weight > self::BYTES) {
                $next = $i;
                break;
            }
            $size += $weight;
            foreach ($own as $id => $file) {
                $files[$id] ??= [...$file, 'as' => (['image' => 'imagen', 'said' => 'archivo'][$file['type']] ?? $file['type']).'-'.(count($files) + 1)];
                // La huella solo la dice quien la usa en su enunciado
                $files[$id] += array_intersect_key($file, ['print' => 1]);
            }
            $as = array_map(fn (array $f): string => $f['as'], $files);
            $case = $version['prompt']['case'] ?? '';
            $figures = array_map(fn (array $f): string => $as[$f['image']['id']], $version['prompt']['figures'] ?? []);
            $question = [
                'kind' => $version['kind'], 'category' => $paths[$row->topic] ??= $this->banks->pathOf($row->topic), 'level' => $row->level,
                ...($row->exam_only ? ['exam_only' => true] : []), ...($case === '' ? [] : ['case' => $case]),
                'stem' => $version['prompt']['stem'], ...($figures === [] ? [] : ['images' => $figures]), 'hint' => $version['hint'], 'explanation' => $version['explanation'],
                'content' => self::named(KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback']), $as),
            ];
            // En una retroalimentación, el archivo va nombrado dentro del texto
            $questions[] = SaidMedia::each($question, fn (string $text): string => strtr($text, $as));
        }
        $packed = [];
        foreach ($files as $file) {
            $packed[$file['as']] = [...array_diff_key($file, ['as' => 1]), 'data' => base64_encode($file['data'])];
        }
        $text = json_encode(['format' => NativeFile::FORMAT, 'version' => NativeFile::VERSION, 'questions' => $questions, ...($packed === [] ? [] : ['files' => $packed])],
            JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);

        return ['name' => 'preguntas-nexoskill'.($from === 0 ? '' : '-desde-'.($from + 1)).'.json', 'text' => $text, 'count' => count($questions), 'left_out' => $left, 'base64' => false, 'next' => $next];
    }

    /**
     * Las imágenes y audios que lleva, por su identificador de aquí.
     *
     * @param  Version  $version
     * @return array<string, array{type: string, data: string, alt?: string, author?: string, license?: string, source?: string, print?: string, name?: string}>|null si falta alguno, o si se retiró
     */
    private function files(array $version): ?array
    {
        $out = [];
        $all = [$version['prompt']['figures'] ?? [], KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback'])];
        $prints = array_column(array_map(fn (array $f): array => ['id' => $f['image']['id'], 'print' => $f['print'] ?? ''], $version['prompt']['figures'] ?? []), 'print', 'id');
        foreach (self::uses($all) as [$type, $id, $name]) {
            if ($type !== 'image') {
                // Uno que no cabe en ningún archivo no se abre: gastaría la memoria
                $bytes = $this->audios->content($id, self::BYTES);
                $about = ['name' => $name];
            } else {
                $row = DB::table('file_annotations')->where('file_id', $id)->whereNull('withdrawn_at')->first(['alt_text', 'author', 'license', 'source']);
                $bytes = $row === null ? null : $this->images->pictureContent($id);
                $about = $row === null ? [] : ['alt' => (string) $row->alt_text, 'author' => (string) $row->author, 'license' => (string) $row->license, 'source' => (string) $row->source,
                    // Con la huella de la primera vez se reconoce como repetida, aunque la imagen se haya rehecho
                    ...(($prints[$id] ?? '') === '' ? [] : ['print' => $prints[$id]])];
            }
            if ($bytes === null) {
                return null;
            }
            $out[$id] = ['type' => $type, ...$about, 'data' => $bytes];
        }

        $said = $this->said->contents(['explanation' => $version['explanation'], 'hint' => $version['hint'], 'content' => $all]);
        if ($said === null) {
            return null;
        }
        foreach ($said as $id => $file) {
            $out[$id] = ['type' => 'said', 'name' => $file['name'], 'data' => $file['bytes']];
        }

        return $out;
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @return list<array{string, string, string}> image, audio o video, su identificador y su nombre
     */
    private static function uses(array $data): array
    {
        $out = [];
        foreach ($data as $key => $value) {
            if (in_array($key, self::MEDIA, true) && is_array($value) && is_string($value['id'] ?? null)) {
                $out[] = [$key, $value['id'], (string) ($value['name'] ?? '')];
            } elseif (is_array($value)) {
                $out = [...$out, ...self::uses($value)];
            }
        }

        return $out;
    }

    /**
     * El contenido con el nombre de cada archivo en lugar de su identificador.
     *
     * @param  array<array-key, mixed>  $data
     * @param  array<string, string>  $as
     * @return array<array-key, mixed>
     */
    private static function named(array $data, array $as): array
    {
        foreach ($data as $key => $value) {
            if (in_array($key, self::MEDIA, true) && is_array($value) && is_string($value['id'] ?? null)) {
                // Lo que se dice de ella en esa pista es de la pregunta, no de la imagen
                $data[$key] = ['file' => $as[$value['id']], ...array_intersect_key($value, ['say' => 1])];
            } elseif (is_array($value)) {
                $data[$key] = self::named($value, $as);
            }
        }

        return $data;
    }
}
