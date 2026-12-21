<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Quien firmó la autorización de un menor. */
final readonly class Guardian
{
    public const array RELATIONSHIPS = ['MADRE', 'PADRE', 'TUTOR'];

    public function __construct(public string $name, public string $relationship, public string $document) {}
}
