<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Quién puede usar y oír cada audio: el de una pregunta y la grabación de un alumno. */
final readonly class QuestionAudio
{
    /** El ejemplo de cada tipo no trae archivo: el navegador lee el texto en voz alta. Solo sirve en la vista previa. */
    public const string SAMPLE = '00000000-0000-0000-0000-000000000000';

    public function __construct(private AudioStore $audios, private FileCatalog $files, private CurrentPerson $person, private CourseDirectory $courses, private TenantContext $context) {}

    /**
     * Se detiene si la pregunta lleva un audio que no sirve o que esta persona no puede usar.
     *
     * @param  array<string, mixed>  $prompt
     */
    public function check(array $prompt, bool $publish): void
    {
        if (! isset($prompt['audio'])) {
            return;
        }
        $file = $this->audios->find($prompt['audio']['id']);
        $message = match (true) {
            $file === null || $file['purpose'] !== AudioStore::QUESTION || ! $this->canUse($prompt['audio']['id'], $file['uploaded_by']) => 'Este audio no sirve aquí. Súbelo de nuevo.',
            $file['status'] === 'INFECTED' => 'Este audio tenía un virus y se eliminó. Sube otro.',
            $publish && $file['status'] !== 'CLEAN' => 'El audio todavía se está revisando. Prueba en un minuto.',
            default => null,
        };
        if ($message !== null) {
            throw ValidationException::withMessages(['content.audio' => $message]);
        }
    }

    /**
     * Lo mismo con los audios y videos de las pistas, estén donde estén.
     *
     * @param  array<array-key, mixed>  $content
     */
    public function checkClips(array $content, bool $publish, bool $sample = false): void
    {
        $wrong = [];
        foreach (self::clips($content, 'content') as $at => [$type, $id]) {
            if ($sample && $id === self::SAMPLE) {
                continue;
            }
            $file = $this->audios->find($id);
            $message = match (true) {
                $file === null || $file['purpose'] !== ($type === 'video' ? AudioStore::QUESTION_VIDEO : AudioStore::QUESTION) || ! $this->canUse($id, $file['uploaded_by']) => "Este $type no sirve aquí. Súbelo de nuevo.",
                $file['status'] === 'INFECTED' => "Este $type tenía un virus y se eliminó. Sube otro.",
                $publish && $file['status'] !== 'CLEAN' => "El $type todavía se está revisando. Prueba en un minuto.",
                default => null,
            };
            if ($message !== null) {
                $wrong[$at] = $message;
            }
        }
        if ($wrong !== []) {
            throw ValidationException::withMessages($wrong);
        }
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @return array<string, array{'audio'|'video', string}> dónde está cada uno subido aquí
     */
    private static function clips(array $data, string $at, bool $media = false): array
    {
        $out = [];
        foreach ($data as $key => $value) {
            if ($media && ($key === 'audio' || $key === 'video') && is_string($value['id'] ?? null)) {
                $out["$at.$key"] = [$key, $value['id']];
            } elseif (is_array($value)) {
                $out = [...$out, ...self::clips($value, "$at.$key", $media || $key === 'media')];
            }
        }

        return $out;
    }

    /**
     * Cambia el audio de la pregunta por un enlace que solo le sirve a esta persona, durante 10 minutos.
     *
     * @param  array<string, mixed>  $shown
     * @return array<string, mixed>
     */
    public function linked(array $shown, string $personId): array
    {
        return isset($shown['audio'])
            ? [...$shown, 'audio' => $shown['audio'] === self::SAMPLE ? null : $this->files->temporaryLink($shown['audio'], $personId)]
            : $shown;
    }

    /** Su contenido, para llevarlo a otra institución. Null si no está, no pasó el antivirus o pesa más que «most». Quien llama ya comprobó el banco. */
    public function content(string $fileId, int $most = PHP_INT_MAX): ?string
    {
        $file = $this->audios->find($fileId);

        return $file === null || $file['purpose'] === AudioStore::RECORDING || $file['status'] !== 'CLEAN' || $file['size'] > $most ? null : $this->audios->content($fileId);
    }

    /**
     * Uno que venía dentro de otro archivo. Pasa por el antivirus como cualquiera que se sube.
     *
     * @return string identificador del archivo
     */
    public function addFrom(string $bytes, string $name, bool $video = false): string
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'audio');
        try {
            file_put_contents($path, $bytes);

            $file = new UploadedFile($path, $name === '' ? 'audio' : $name, test: true);

            return $video ? $this->audios->storeQuestionVideo($file) : $this->audios->storeQuestionAudio($file);
        } finally {
            @unlink($path);
        }
    }

    /** Para que el docente oiga en el formulario el audio que ya tiene la pregunta. */
    public function linkForEditor(string $fileId): string
    {
        $file = $this->audios->find($fileId);
        abort_if($file === null || $file['purpose'] === AudioStore::RECORDING || ! $this->canUse($fileId, $file['uploaded_by']), 404);

        return $this->files->temporaryLink($fileId, $this->person->id());
    }

    /** La grabación de un alumno: la oyen él y quienes dictan el curso donde la envió. Nadie más, ni el administrador. */
    public function linkToRecording(string $fileId): string
    {
        $file = $this->audios->find($fileId);
        abort_if($file === null || $file['purpose'] !== AudioStore::RECORDING, 404);

        if ($file['uploaded_by'] !== $this->person->id()) {
            // Los intentos los lee el servidor; aquí solo se saca de qué curso es
            $course = $this->context->elevate(fn () => DB::table('submission_answers as a')->join('submission_items as i', 'i.id', '=', 'a.submission_item_id')
                ->join('submissions as s', 's.id', '=', 'i.submission_id')->whereRaw("a.response_json->>'recording' = ?", [$fileId])->value('s.course_id'));
            abort_unless(is_string($course) && $this->person->role() === 'TEACHER' && $this->courses->teaches($course), 403, 'Esta grabación solo la oyen el alumno y sus docentes.');
        }

        return $this->files->temporaryLink($fileId, $this->person->id());
    }

    /** ¿Puede enviarla este alumno? Tiene que ser suya, estar revisada y no haberse usado. */
    public function checkRecording(string $fileId, string $studentId): void
    {
        $file = $this->audios->find($fileId);
        $message = match (true) {
            $file === null || $file['purpose'] !== AudioStore::RECORDING || $file['uploaded_by'] !== $studentId
                || DB::table('submission_answers')->whereRaw("response_json->>'recording' = ?", [$fileId])->exists() => 'Esa grabación no sirve aquí. Graba de nuevo.',
            $file['status'] === 'INFECTED' => 'No se pudo guardar tu grabación. Graba de nuevo.',
            $file['status'] !== 'CLEAN' => 'Tu grabación todavía se está revisando. Prueba en un minuto.',
            default => null,
        };
        if ($message !== null) {
            throw ValidationException::withMessages(['response' => $message]);
        }
    }

    /** El audio es suyo, o ya está en una pregunta que puede abrir. */
    private function canUse(string $fileId, ?string $uploadedBy): bool
    {
        if ($uploadedBy === $this->person->id()) {
            return true;
        }

        return DB::table('question_versions as v')->join('questions as q', 'q.id', '=', 'v.question_id')->join('skills as t', 't.id', '=', 'q.skill_id')
            ->join('question_banks as b', 'b.id', '=', 't.bank_id')
            // El de una pista puede estar en cualquier parte, también en la clave
            ->where(fn ($q) => $q->whereRaw("v.prompt_json->'audio'->>'id' = ?", [$fileId])
                ->orWhere(fn ($q) => $q->whereRaw("v.prompt_json::text like '%\"media\"%'")->whereRaw('v.prompt_json::text like ?', ["%$fileId%"]))
                ->orWhereExists(fn ($e) => $e->selectRaw('1')->from('question_version_secrets as s')->whereColumn('s.question_version_id', 'v.id')->whereRaw("s.answer_key_json::text like '%\"media\"%'")->whereRaw('s.answer_key_json::text like ?', ["%$fileId%"])))->distinct()->pluck('b.course_id')
            ->contains(fn (?string $course): bool => $course === null || $this->courses->canEdit($course));
    }
}
