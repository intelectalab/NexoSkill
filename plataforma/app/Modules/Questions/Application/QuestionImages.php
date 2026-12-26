<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * La biblioteca de imágenes de la institución: la usa todo su personal, y ninguna entra sin autor, licencia y fuente.
 *
 * En una pregunta, una imagen es siempre la clave «image» con su «id» y su «ratio», esté donde esté.
 */
final readonly class QuestionImages
{
    /** Así empieza el «id» de los dibujos de ejemplo, que ya trae la página. Solo sirven en la vista previa. */
    public const string SAMPLE = '00000000-0000-0000-0000-';

    /** Las que permiten usar la imagen en una plataforma de pago: ni «NC» ni «ND». */
    public const array LICENSES = ['OWN', 'PERMISSION', 'PUBLIC', 'CC0', 'CC_BY', 'CC_BY_SA'];

    private const int PAGE = 24;

    public function __construct(private ImageStore $images, private FileCatalog $files, private CurrentPerson $person, private TenantContext $context, private CourseDirectory $courses) {}

    /** @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}} */
    public function page(string $search, int $page): array
    {
        $query = DB::table('file_annotations as a')->join('files as f', 'f.id', '=', 'a.file_id');
        if ($search !== '') {
            $like = '%'.addcslashes($search, '\\%_').'%';
            $query->where(fn ($q) => $q->where('a.alt_text', 'ilike', $like)->orWhere('a.author', 'ilike', $like));
        }
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('a.created_at')->orderBy('a.file_id')->forPage($page, self::PAGE)->get(['a.*', 'f.uploaded_by']);

        return [
            'data' => array_values($rows->map(fn (stdClass $r): array => [...$this->shown($r, $this->person->id()), 'can_change' => $this->canChange($r->uploaded_by)])->all()),
            'meta' => ['total' => $total, 'page' => $page, 'pages' => max(1, (int) ceil($total / self::PAGE))],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function add(UploadedFile $upload, array $data): array
    {
        $about = self::about($data);

        return DB::transaction(function () use ($upload, $about): array {
            $picture = $this->images->storePicture($upload);
            DB::table('file_annotations')->insert([...$about, 'tenant_id' => $this->context->tenantId(), 'file_id' => $picture['id'], 'ratio' => $picture['ratio']]);

            return $this->one($picture['id']);
        });
    }

    /**
     * Una que venía dentro de otro archivo. Quien llama borra las suyas del disco si después no se guarda nada.
     *
     * @param  array<string, mixed>  $about  alt, author, license y source
     * @return array{id: string, ratio: float}
     */
    public function addFrom(string $bytes, array $about): array
    {
        $about = self::about($about);
        $picture = self::withFile($bytes, $this->images->storePicture(...));
        DB::table('file_annotations')->insert([...$about, 'tenant_id' => $this->context->tenantId(), 'file_id' => $picture['id'], 'ratio' => $picture['ratio']]);

        return $picture;
    }

    /**
     * Para mostrarla antes de guardarla: chica y dentro de la misma respuesta.
     *
     * @return array{id: string, ratio: float, url: string, alt: string}
     */
    public function shownFrom(string $bytes, string $alt): array
    {
        $webp = self::withFile($bytes, fn (UploadedFile $file): string => $this->images->toWebp($file, 800, 'file'));
        [$width, $height] = getimagesizefromstring($webp) ?: [1, 1];

        return ['id' => '', 'ratio' => max(0.001, round($width / max(1, $height), 3)), 'url' => 'data:image/webp;base64,'.base64_encode($webp), 'alt' => $alt];
    }

    /** @param list<string> $ids */
    public function forget(array $ids): void
    {
        $this->images->forgetPictures($ids);
    }

    /**
     * @template T
     *
     * @param  \Closure(UploadedFile): T  $use
     * @return T
     */
    private static function withFile(string $bytes, \Closure $use): mixed
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'imagen');
        try {
            file_put_contents($path, $bytes);

            return $use(new UploadedFile($path, 'imagen', test: true));
        } finally {
            @unlink($path);
        }
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function change(string $id, array $data): array
    {
        $this->authorize($id);
        DB::table('file_annotations')->where('file_id', $id)->update(self::about($data));

        return $this->one($id);
    }

    /** Una que ya está en una pregunta o en un curso no se borra: la pueden tener delante los alumnos. */
    public function remove(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $this->authorize($id);
            $used = DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
                ->where(fn ($q) => $q->whereRaw('v.prompt_json::text like ?', ["%$id%"])->orWhereRaw('s.answer_key_json::text like ?', ["%$id%"]))->exists();
            if ($used) {
                throw ValidationException::withMessages(['image' => 'Esta imagen ya está en una pregunta y no se puede borrar.']);
            }
            if ($this->courses->showsImage($id)) {
                throw ValidationException::withMessages(['image' => 'Esta imagen ya está en la portada o en una lámina de un curso y no se puede borrar.']);
            }
            DB::table('file_annotations')->where('file_id', $id)->delete();
            $this->images->deletePicture($id);
        });
    }

    /**
     * Se detiene si el contenido lleva una imagen que no está en la biblioteca. Al guardar, la deja apartada
     * para que nadie la borre en ese momento.
     *
     * @param  array<array-key, mixed>  $content  lo que envió el formulario
     */
    public function check(array $content, bool $sample): void
    {
        $found = self::find($content, 'content');
        $ids = array_filter($found, Str::isUuid(...));
        $known = $ids === [] ? [] : DB::table('file_annotations')->whereIn('file_id', array_unique($ids))->sharedLock()->pluck('file_id')->all();
        $bad = array_filter($found, fn (string $id): bool => ! in_array($id, $known, true) && ! ($sample && str_starts_with($id, self::SAMPLE)));

        if ($bad !== []) {
            throw ValidationException::withMessages(array_map(fn (string $id): string => str_starts_with($id, self::SAMPLE)
                ? 'Este dibujo es solo de ejemplo. Elige una imagen de la biblioteca o sube la tuya.' : 'Esta imagen ya no está en la biblioteca. Elige otra.', $bad));
        }
    }

    /**
     * Completa cada imagen con su enlace para esta persona, su descripción y a quién se debe. Sin persona, con el de la
     * página de cursos que cualquiera abre.
     *
     * @template K of array-key
     *
     * @param  array<K, mixed>  $shown
     * @return array<K, mixed>
     */
    public function linked(array $shown, ?string $personId): array
    {
        $ids = array_unique(self::find($shown, ''));
        $known = $ids === [] ? [] : DB::table('file_annotations')->whereIn('file_id', $ids)->get()->keyBy('file_id')->all();

        return $this->fill($shown, $known, $personId);
    }

    /**
     * @template K of array-key
     *
     * @param  array<K, mixed>  $data
     * @param  array<string, stdClass>  $known
     * @return array<K, mixed>
     */
    private function fill(array $data, array $known, ?string $personId): array
    {
        foreach ($data as $key => $value) {
            if ($key === 'image' && is_string($value['id'] ?? null)) {
                $row = $known[$value['id']] ?? null;
                $data[$key] = $row === null ? [...$value, 'url' => null] : $this->shown($row, $personId);
            } elseif (is_array($value)) {
                $data[$key] = $this->fill($value, $known, $personId);
            }
        }

        return $data;
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @return array<string, string> dónde está cada imagen y cuál es
     */
    private static function find(array $data, string $at): array
    {
        $found = [];
        foreach ($data as $key => $value) {
            if ($key === 'image' && is_string($value['id'] ?? null)) {
                $found["$at.image"] = $value['id'];
            } elseif (is_array($value)) {
                $found = [...$found, ...self::find($value, "$at.$key")];
            }
        }

        return $found;
    }

    /** @return array<string, mixed> */
    private function one(string $id): array
    {
        return [...$this->shown(DB::table('file_annotations')->where('file_id', $id)->sole(), $this->person->id()), 'can_change' => true];
    }

    /** @return array<string, mixed> */
    private function shown(stdClass $row, ?string $personId): array
    {
        return ['id' => $row->file_id, 'ratio' => (float) $row->ratio, 'url' => $personId === null ? "/api/v1/web/pictures/{$row->file_id}" : $this->files->pictureLink($row->file_id, $personId),
            'alt' => $row->alt_text, 'author' => $row->author, 'license' => $row->license, 'source' => $row->source];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, string>
     */
    private static function about(array $data): array
    {
        $clean = validator($data, [
            'alt' => ['required', 'string', 'max:300'],
            'author' => ['required', 'string', 'max:200'],
            'license' => ['required', Rule::in(self::LICENSES)],
            'source' => [Rule::requiredIf(($data['license'] ?? null) !== 'OWN'), 'nullable', 'string', 'max:500'],
        ], [
            'alt.*' => 'Di qué se ve, en hasta 300 letras. Lo oye quien no puede ver la imagen.',
            'author.*' => 'Escribe quién la hizo.',
            'license.*' => 'Elige la licencia. Sin ella no se puede usar.',
            'source.*' => 'Escribe de dónde salió: la dirección de la página o el nombre del libro.',
        ])->validate();

        return ['alt_text' => trim($clean['alt']), 'author' => trim($clean['author']), 'license' => $clean['license'], 'source' => trim((string) ($clean['source'] ?? '')) ?: 'Obra propia'];
    }

    private function authorize(string $id): void
    {
        $row = DB::table('file_annotations as a')->join('files as f', 'f.id', '=', 'a.file_id')->where('a.file_id', $id)->lock('for update of a')->first(['f.uploaded_by']);
        abort_if($row === null, 404);
        abort_unless($this->canChange($row->uploaded_by), 403, 'Esta imagen la cambia quien la subió o el administrador.');
    }

    private function canChange(?string $uploadedBy): bool
    {
        return $uploadedBy === $this->person->id() || $this->person->role() === 'COORDINATOR';
    }
}
