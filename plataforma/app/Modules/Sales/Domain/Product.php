<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Lo que se vende: un curso, o un paquete con varios. */
final readonly class Product
{
    /**
     * @param  non-empty-array<string, string>  $courses  título de cada curso, por identificador
     * @param  ModulePlan|null  $plan  si se vende por módulos
     */
    public function __construct(public string $id, public bool $isBundle, public string $title, public array $courses, public int $price = 0, public int $maxParts = 1, public ?ModulePlan $plan = null) {}
}
