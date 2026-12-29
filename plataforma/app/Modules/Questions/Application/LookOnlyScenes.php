<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Modules\Questions\Domain\Scene;
use Illuminate\Validation\ValidationException;

final readonly class LookOnlyScenes implements Scenes
{
    public function __construct(private QuestionImages $images, private CurrentPerson $person) {}

    public function clean(array $scene, string $field, array $fields = []): array
    {
        try {
            $clean = Scene::clean($scene, $fields);
            $this->images->check($clean, sample: false);
        } catch (ValidationException $e) {
            // Aquí adentro todo se llama «content»
            $names = array_map(fn (string $name): string => $field.substr($name, strlen('content')), array_keys($e->errors()));
            throw ValidationException::withMessages(array_combine($names, $e->errors()));
        }

        return $clean;
    }

    public function linked(array $scenes, bool $open = false): array
    {
        return $scenes === [] ? [] : $this->images->linked($scenes, $open ? null : $this->person->id());
    }
}
