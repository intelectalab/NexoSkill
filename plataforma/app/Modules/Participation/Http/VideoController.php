<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Rooms;
use App\Modules\Participation\Application\Video;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

final readonly class VideoController
{
    public function __construct(private Rooms $rooms, private Video $video) {}

    public function show(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->video->show($this->rooms->enter($course, $item, 'VIDEO'))]);
    }

    public function progress(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['second' => ['required', 'integer', 'between:0,86400'], 'ended' => ['required', 'boolean']]);

        return new JsonResponse(['data' => ['done' => $this->video->advance($this->rooms->enter($course, $item, 'VIDEO'), $request->integer('second'), $request->boolean('ended'))]]);
    }

    public function again(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->video->again($this->rooms->enter($course, $item, 'VIDEO'))]);
    }

    public function answer(Request $request, string $course, string $item, string $pause): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'nullable', 'array']]);

        return new JsonResponse(['data' => $this->video->answer($this->rooms->enter($course, $item, 'VIDEO'), $pause, $request->string('key')->value(), (array) ($request->input('response') ?? []))]);
    }

    public function record(Request $request, string $course, string $item, string $pause): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:15360']], ['file.*' => 'No se pudo guardar la grabación. Graba de nuevo.']);
        $recording = $request->file('file');
        assert($recording instanceof UploadedFile);

        return new JsonResponse(['data' => ['id' => $this->video->record($this->rooms->enter($course, $item, 'VIDEO'), $pause, $recording)]], 201);
    }
}
