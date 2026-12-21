<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/**
 * Los tipos que empiezan con un audio. Aquí solo se anota cuál es; si existe y si quien edita puede usarlo
 * lo comprueba QuestionAudio. Lo que se dice en él se muestra al cerrar la pregunta.
 */
trait Listening
{
    private const array AUDIO_RULES = [
        'audio' => ['required', 'array'],
        'audio.id' => ['required', 'uuid'],
        'audio.name' => ['nullable', 'string', 'max:200'],
        'transcript' => ['nullable', 'string', 'max:6000'],
    ];

    private const array AUDIO_MESSAGES = ['audio.*' => 'Sube o graba el audio.', 'audio.*.*' => 'Sube o graba el audio.', 'transcript.*' => 'Lo que se dice admite hasta 6000 letras.'];

    /**
     * @param  array<string, mixed>  $clean
     * @return array{id: string, name: string}
     */
    private static function audio(array $clean): array
    {
        return ['id' => $clean['audio']['id'], 'name' => self::text($clean['audio']['name'] ?? null)];
    }
}
