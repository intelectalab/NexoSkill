<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Los archivos de un tema del foro o de una publicación del muro. */
final readonly class PostFiles
{
    /** Lo que acompaña a una publicación. */
    public const array RULES = ['file_ids' => ['present', 'array', 'max:10'], 'file_ids.*' => ['uuid', 'distinct']];

    private const array TYPES = ['PDF', 'IMAGE', 'WORD', 'EXCEL'];

    public function __construct(private TenantContext $context, private WorkStore $works, private FileCatalog $files) {}

    /**
     * @param  bool  $onlyPhotos  lo demás se rechaza
     * @return array{id: string, name: string, size: int, mime: string, status: string}
     */
    public function receive(Room $room, Request $request, bool $onlyPhotos = false): array
    {
        $room->requireOpen();
        $request->validate(['file' => ['required', 'file']], ['file.*' => 'No se pudo subir el archivo. Revisa que no pese demasiado y prueba otra vez.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return $this->works->storeWork($file, $onlyPhotos ? ['IMAGE'] : self::TYPES, 25);
    }

    /**
     * @param  'topic_id'|'wall_post_id'|'glossary_entry_id'  $owner
     * @param  list<string>  $fileIds
     */
    public function attach(Room $room, string $owner, string $ownerId, array $fileIds, bool $onlyPhotos = false): void
    {
        // Pudo subirlo en otra parte del curso, donde sí se aceptan documentos
        if ($onlyPhotos && array_filter($this->files->describe($fileIds), fn (array $f): bool => ! str_starts_with($f['mime'], 'image/')) !== []) {
            throw ValidationException::withMessages(['file_ids' => 'Aquí solo se aceptan fotos.']);
        }
        // Un archivo sirve para una sola publicación; los de una petición repetida ya están en la suya
        $free = array_diff($fileIds, DB::table('post_files')->whereIn('file_id', $fileIds)->pluck('file_id')->all());
        if (count($free) !== count($fileIds) || count($this->works->ownWork($fileIds, $room->personId)) !== count($fileIds)) {
            throw ValidationException::withMessages(['file_ids' => 'Uno de los archivos ya no sirve. Quítalo y súbelo de nuevo.']);
        }
        DB::table('post_files')->insert(array_map(fn (string $id, int $i): array => [
            'tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, $owner => $ownerId, 'file_id' => $id, 'author_id' => $room->personId, 'position' => $i,
        ], $fileIds, array_keys($fileIds)));
    }

    /**
     * @param  'topic_id'|'wall_post_id'|'glossary_entry_id'  $owner
     * @param  array<array-key, mixed>  $ownerIds
     * @return array<string, list<array<string, mixed>>> por publicación, con un enlace para quien mira
     */
    public function of(Room $room, string $owner, array $ownerIds): array
    {
        $rows = DB::table('post_files')->whereIn($owner, $ownerIds)->orderBy('position')->get([$owner, 'file_id']);
        $described = $this->files->describe(array_values($rows->pluck('file_id')->all()));
        $found = [];
        foreach ($rows as $row) {
            $file = $described[$row->file_id] ?? null;
            // Uno con virus ya se borró: no se muestra a nadie
            if ($file !== null && $file['status'] !== 'INFECTED') {
                $image = str_starts_with($file['mime'], 'image/');
                $found[$row->$owner][] = [...$file, 'url' => match (true) {
                    $file['status'] !== 'CLEAN' => null,
                    $image => $this->files->pictureLink($file['id'], $room->personId),
                    default => $this->files->temporaryLink($file['id'], $room->personId),
                }];
            }
        }

        return $found;
    }
}
