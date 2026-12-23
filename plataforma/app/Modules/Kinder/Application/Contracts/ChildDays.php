<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application\Contracts;

/** Lo que la familia de un niño de kinder puede mirar. Quien llama ya comprobó el vínculo. */
interface ChildDays
{
    /**
     * @param  array<string, string>  $courses  título por curso; los que no son de kinder no cuentan
     * @return array{days: list<array<string, mixed>>, areas: list<array<string, mixed>>}|null null si no está en kinder
     */
    public function of(string $studentId, array $courses): ?array;
}
