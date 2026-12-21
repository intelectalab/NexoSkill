<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\QuestionAudio;
use Illuminate\Http\JsonResponse;

/** Enlaces para oír. Duran 10 minutos y solo le sirven a quien los pidió. */
final readonly class AudioController
{
    public function __construct(private QuestionAudio $audio) {}

    public function question(string $file): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->audio->linkForEditor($file)]]);
    }

    public function recording(string $file): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $this->audio->linkToRecording($file)]]);
    }
}
