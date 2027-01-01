<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/** Audios que no son material de un curso: los de una pregunta y las grabaciones de los alumnos. También el video de una pista. */
interface AudioStore
{
    public const string RECORDING = 'answer_recording';

    public const string QUESTION = 'question_audio';

    public const string QUESTION_VIDEO = 'question_video';

    /**
     * Guarda una grabación de quien hace la petición y la manda al antivirus.
     *
     * @return string identificador del archivo
     *
     * @throws ValidationException en el campo «file»
     */
    public function storeRecording(UploadedFile $upload): string;

    /**
     * Guarda el audio de una pregunta y lo manda al antivirus.
     *
     * @return string identificador del archivo
     *
     * @throws ValidationException en el campo «file»
     */
    public function storeQuestionAudio(UploadedFile $upload): string;

    /**
     * Lo mismo con el video de una pista.
     *
     * @throws ValidationException en el campo «file»
     */
    public function storeQuestionVideo(UploadedFile $upload): string;

    /** Lo que hay dentro. Quien llama ya comprobó que puede oírlo. Null si no está. */
    public function content(string $fileId): ?string;

    /** @return array{purpose: string, uploaded_by: string|null, status: string, size: int}|null */
    public function find(string $fileId): ?array;
}
