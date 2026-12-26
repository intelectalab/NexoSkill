<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application\Contracts;

/** Por dónde entra quien llega desde Moodle, sin escribir una contraseña. */
interface MoodleDoor
{
    /**
     * El código con que llegó. Sirve una sola vez.
     *
     * @return array{person: string, platform: string, path: string}|null quién es, de qué Moodle y qué vino a hacer
     */
    public function redeem(string $code): ?array;

    /** Ese Moodle sigue conectado. */
    public function isOpen(string $platform): bool;
}
