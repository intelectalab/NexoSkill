<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\ImageUse;
use App\Modules\Questions\Domain\PlainText;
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
 * En una pregunta, una imagen es siempre la clave «image» con su «id» y su «ratio», esté donde esté. Dentro de «media», lo que
 * suena o se mueve recibe su enlace aquí mismo.
 */
final readonly class QuestionImages
{
    /** Así empieza el «id» de los dibujos de ejemplo, que ya trae la página. Solo sirven en la vista previa. */
    public const string SAMPLE = '00000000-0000-0000-0000-';

    /** Las que permiten usar la imagen en una plataforma de pago: ni «NC» ni «ND». */
    public const array LICENSES = ['OWN', 'PERMISSION', 'PUBLIC', 'CC0', 'CC_BY', 'CC_BY_SA'];

    /** Lo que se dice de una imagen cuando su descripción diría la respuesta. */
    public const string HUSHED = 'Imagen de la pista. Su descripción diría la respuesta.';

    /** En lugar del autor, si su nombre diría la respuesta. */
    public const string LATER = 'autor al terminar';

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
        // Un dibujo se elige en su pestaña, y una retirada ya no se usa
        $query->whereNull('a.withdrawn_at')->where(fn ($q) => $q->whereNull('a.origin')->orWhere('a.origin', '<>', 'DRAWING'));
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('a.created_at')->orderBy('a.file_id')->forPage($page, self::PAGE)->get(['a.*', 'f.uploaded_by']);

        return [
            'data' => array_values($rows->map(fn (stdClass $r): array => [...$this->shown($r, $this->person->id()), 'can_change' => $this->canChange($r->uploaded_by), 'can_withdraw' => $this->person->role() === 'COORDINATOR'])->all()),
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
        // Un dibujo de NexoSkill se guarda una sola vez
        $isDrawing = preg_match('/^dibujo:[a-z-]{1,40}$/', $about['source']) === 1 && $about['license'] === 'OWN';
        $before = $isDrawing ? $this->fromSource($about['source']) : null;
        if ($before !== null) {
            return $before;
        }

        // El recorte de una de un banco libre se sigue debiendo a su autor
        $free = str_starts_with($about['source'], 'https://') ? DB::table('file_annotations')->where('source', $about['source'])->whereIn('origin', ['COMMONS', 'OPENVERSE'])->first(['origin', 'author', 'license', 'license_url']) : null;

        return DB::transaction(function () use ($upload, $about, $isDrawing, $free): array {
            $picture = $this->images->storePicture($upload);
            DB::table('file_annotations')->insert([...$about, 'origin' => $isDrawing ? 'DRAWING' : null, ...(array) $free, 'tenant_id' => $this->context->tenantId(), 'file_id' => $picture['id'], 'ratio' => $picture['ratio']]);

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
        $origin = DB::table('file_annotations')->where('file_id', $id)->first(['origin', 'author', 'license', 'source']);
        // De un banco libre solo se corrige qué se ve: a quién se debe no se toca
        $about = self::about($origin?->origin === null ? $data : [...$data, 'author' => $origin->author, 'license' => $origin->license, 'source' => $origin->source]);
        DB::table('file_annotations')->where('file_id', $id)->update($about);

        return $this->one($id);
    }

    /** @return array<string, mixed>|null la que ya se trajo de esa página */
    public function fromSource(string $source): ?array
    {
        $id = DB::table('file_annotations')->where('source', $source)->whereNotNull('origin')->whereNull('withdrawn_at')->orderBy('created_at')->value('file_id');

        return $id === null ? null : $this->one($id);
    }

    /**
     * De un banco libre: el autor, la licencia y la fuente los pone el sistema.
     *
     * @param  array{origin: string, author: string, license: string, license_url: string, source: string}  $from
     * @return array<string, mixed>
     */
    public function addFree(string $bytes, array $from, string $alt): array
    {
        return DB::transaction(function () use ($bytes, $from, $alt): array {
            $picture = self::withFile($bytes, $this->images->storePicture(...));
            DB::table('file_annotations')->insert([
                'tenant_id' => $this->context->tenantId(), 'file_id' => $picture['id'], 'ratio' => $picture['ratio'], 'alt_text' => $alt,
                ...array_intersect_key($from, array_flip(['origin', 'author', 'license', 'license_url', 'source'])),
            ]);

            return $this->one($picture['id']);
        });
    }

    /** Chica y rehecha: lo que manda un banco de fuera no llega tal cual al navegador. */
    public function small(string $bytes): string
    {
        return self::withFile($bytes, fn (UploadedFile $file): string => $this->images->toWebp($file, 330, 'file'));
    }

    /** Por un reclamo. Donde estaba, en cualquier curso, queda un recuadro que lo dice; la original se borra del disco. */
    public function withdraw(string $id): void
    {
        abort_unless($this->person->role() === 'COORDINATOR', 403, 'La retira la administración.');
        DB::transaction(function () use ($id): void {
            $row = DB::table('file_annotations')->where('file_id', $id)->whereNull('withdrawn_at')->lockForUpdate()->first();
            abort_if($row === null, 404);
            // Una recortada queda como otra imagen, con la misma página de origen
            $ids = array_values(DB::table('file_annotations')->where('file_id', $id)
                ->when(str_starts_with($row->source, 'https://'), fn ($q) => $q->orWhere('source', $row->source))->pluck('file_id')->map(strval(...))->all());
            DB::table('file_annotations')->whereIn('file_id', $ids)->update(['withdrawn_at' => now(), 'alt_text' => 'Imagen retirada']);
            $this->images->blank($ids);
            DB::table('audit_events')->insert([
                'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'image.withdrawn',
                'ip_address' => request()->ip(), 'subject_type' => 'file', 'subject_id' => $id, 'changes_json' => json_encode(['name' => $row->alt_text], JSON_THROW_ON_ERROR),
            ]);
        });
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
            /** @var ImageUse $other */
            foreach (app()->tagged(ImageUse::TAG) as $other) {
                if (($where = $other->where($id)) !== null) {
                    throw ValidationException::withMessages(['image' => "Esta imagen ya está en $where y no se puede borrar."]);
                }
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
        $known = $ids === [] ? [] : DB::table('file_annotations')->whereIn('file_id', array_unique($ids))->whereNull('withdrawn_at')->sharedLock()->pluck('file_id')->all();
        $bad = array_filter($found, fn (string $id): bool => ! in_array($id, $known, true) && ! ($sample && str_starts_with($id, self::SAMPLE)));

        if ($bad !== []) {
            throw ValidationException::withMessages(array_map(fn (string $id): string => str_starts_with($id, self::SAMPLE)
                ? 'Este dibujo es solo de ejemplo. Elige una imagen de la biblioteca o sube la tuya.' : 'Esta imagen ya no está en la biblioteca. Elige otra.', $bad));
        }
    }

    /**
     * Qué se ve en cada imagen que lleva ese contenido.
     *
     * @param  array<array-key, mixed>  $content
     * @return array<string, string> por su identificador
     */
    public function alts(array $content): array
    {
        $ids = array_unique(array_filter(self::find($content, ''), Str::isUuid(...)));

        /** @var array<string, string> */
        return $ids === [] ? [] : DB::table('file_annotations')->whereIn('file_id', $ids)->pluck('alt_text', 'file_id')->all();
    }

    /**
     * Las mismas pistas, sin que la descripción de una imagen diga su respuesta: quien usa un lector de pantalla no juega con
     * ventaja, y nadie la lee mirando la página. El docente puede escribir otra descripción para esa pista. De dónde salió
     * tampoco se dice hasta cerrar la pregunta: la dirección suele llevar el nombre de lo que se ve, a veces en otro idioma.
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, string>  $answers  por el identificador de cada pista
     * @return array<string, mixed>
     */
    public function quiet(array $data, array $answers): array
    {
        $ids = array_unique(array_filter(self::find($data, ''), Str::isUuid(...)));
        $authors = $ids === [] ? [] : DB::table('file_annotations')->whereIn('file_id', $ids)->pluck('author', 'file_id')->all();

        return self::hushed($data, $answers, $this->alts($data), $authors);
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @param  array<string, string>  $answers
     * @param  array<string, string>  $alts
     * @param  array<string, string>  $authors
     * @return ($data is array<string, mixed> ? array<string, mixed> : array<array-key, mixed>)
     */
    private static function hushed(array $data, array $answers, array $alts, array $authors): array
    {
        $answer = is_string($data['id'] ?? null) ? $answers[$data['id']] ?? null : null;
        $image = $data['media']['image'] ?? null;
        if ($answer !== null && is_array($image)) {
            $image = [...$image, 'quiet' => self::tells($authors[$image['id']] ?? '', $answer) ? 'AUTHOR' : 'SOURCE',
                ...(self::tells($image['say'] ?? $alts[$image['id']] ?? '', $answer) ? ['say' => self::HUSHED] : [])];

            return array_replace($data, ['media' => [...$data['media'], 'image' => $image]]);
        }

        return array_map(fn (mixed $value): mixed => is_array($value) ? self::hushed($value, $answers, $alts, $authors) : $value, $data);
    }

    /**
     * Las imágenes de las que se calló algo, para decir a quién se deben al cerrar la pregunta.
     *
     * @param  array<array-key, mixed>  $data
     * @return list<array{image: array{id: string, ratio: float}}>
     */
    public static function owed(array $data): array
    {
        $out = [];
        foreach ($data as $key => $value) {
            if ($key === 'image' && isset($value['quiet'])) {
                $out[$value['id']] = ['image' => ['id' => $value['id'], 'ratio' => $value['ratio']]];
            } elseif (is_array($value)) {
                foreach (self::owed($value) as $one) {
                    $out[$one['image']['id']] = $one;
                }
            }
        }

        return array_values($out);
    }

    /**
     * Para quien enseña: con todo lo que se le calla al alumno.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public static function whole(array $data): array
    {
        unset($data['quiet']);

        return array_map(fn (mixed $value): mixed => is_array($value) ? self::whole($value) : $value, $data);
    }

    private static function tells(string $say, string $answer): bool
    {
        [$say, $answer] = [PlainText::fold($say, false, false), PlainText::fold($answer, false, false)];

        // «pumas» también dice «puma»; de una muy corta, solo la palabra entera
        return $answer !== '' && preg_match('/(?<![\p{L}\p{N}])'.preg_quote($answer, '/').(mb_strlen($answer) > 3 ? '' : '(?![\p{L}\p{N}])').'/u', $say) === 1;
    }

    /**
     * La huella de cada imagen guardada, como la que lleva la figura que vino en un archivo.
     *
     * @param  list<string>  $ids
     * @return array<string, string> por su identificador
     */
    public function prints(array $ids): array
    {
        return $ids === [] ? [] : array_map(fn (mixed $sum): string => substr((string) $sum, 0, 16), DB::table('files')->whereIn('id', $ids)->pluck('checksum', 'id')->all());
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
    private function fill(array $data, array $known, ?string $personId, bool $media = false): array
    {
        foreach ($data as $key => $value) {
            if ($key === 'image' && is_string($value['id'] ?? null)) {
                $row = $known[$value['id']] ?? null;
                $say = $value['say'] ?? null;
                $data[$key] = $row === null ? [...$value, 'url' => null] : [...$this->shown($row, $personId, ($value['small'] ?? false) === true), ...(is_string($say) && $row->withdrawn_at === null ? ['alt' => $say, 'say' => $say] : []),
                    ...(isset($value['quiet']) ? ['source' => '', ...($value['quiet'] === 'AUTHOR' ? ['author' => self::LATER] : [])] : [])];
            } elseif ($media && ($key === 'audio' || $key === 'video') && is_string($value['id'] ?? null)) {
                // Lo que suena en una pista se vuelve a oír durante toda la actividad: su enlace dura lo que el de una imagen
                $data[$key] = [...$value, 'url' => match (true) {
                    $value['id'] === QuestionAudio::SAMPLE => null,
                    $personId === null => "/api/v1/web/pictures/{$value['id']}",
                    default => $this->files->pictureLink($value['id'], $personId),
                }];
            } elseif (is_array($value)) {
                $data[$key] = $this->fill($value, $known, $personId, $media || $key === 'media');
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

    /**
     * @param  bool  $small  se ve chica, como en una carta: baja achicada
     * @return array<string, mixed>
     */
    private function shown(stdClass $row, ?string $personId, bool $small = false): array
    {
        return ['id' => $row->file_id, 'ratio' => (float) $row->ratio, 'url' => $personId === null ? "/api/v1/web/pictures/{$row->file_id}" : $this->files->pictureLink($row->file_id, $personId, $small),
            'alt' => $row->alt_text, 'author' => $row->withdrawn_at === null ? $row->author : '', 'license' => $row->license, 'license_url' => $row->license_url, 'source' => $row->source, 'free' => $row->origin === 'COMMONS' || $row->origin === 'OPENVERSE'];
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
