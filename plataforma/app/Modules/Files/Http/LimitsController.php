<?php

declare(strict_types=1);

namespace App\Modules\Files\Http;

use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Files\Application\KeepLimits;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class LimitsController
{
    public function __construct(private UploadLimits $limits) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => ['limits' => $this->limits->now(), 'ceiling' => $this->limits->ceiling()]]);
    }

    public function update(Request $request): JsonResponse
    {
        $most = $this->limits->ceiling();
        $kinds = array_keys(KeepLimits::USUAL);
        $request->validate(array_fill_keys($kinds, ['required', 'integer', "between:1,$most"]), array_fill_keys(array_map(fn (string $kind): string => "$kind.*", $kinds), "Escribe de 1 a $most MB: es lo más que recibe el servidor."));
        $this->limits->change(['video' => $request->integer('video'), 'audio' => $request->integer('audio'), 'document' => $request->integer('document'), 'image' => $request->integer('image')]);

        return $this->show();
    }
}
