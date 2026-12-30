<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Datos ya validados de alguien que se va a crear. */
final readonly class NewPerson
{
    public function __construct(
        public string $firstName,
        public string $lastName,
        public ?string $email,
        public ?string $code = null,
        public ?string $birthDate = null,
        public ?Guardian $guardian = null,
        public ?string $phone = null,
        public ?string $documentType = null,
        public ?string $documentNumber = null,
        /** El que se eligió al lado del teléfono. */
        public ?string $phoneCountry = null,
    ) {}
}
