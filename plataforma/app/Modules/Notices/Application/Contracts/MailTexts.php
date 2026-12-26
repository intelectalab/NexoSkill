<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application\Contracts;

/** Lo que la institución escribió para los correos que salen solos. */
interface MailTexts
{
    /** @return array{subject: string, body: string} el correo con el que alguien crea su contraseña */
    public function welcome(string $name): array;
}
