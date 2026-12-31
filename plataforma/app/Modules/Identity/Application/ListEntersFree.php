<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** La lista lleva a cursos que se pagan por partes: antes de cargarla se dice qué pasa, y por módulos se elige cómo pagan. */
final class ListEntersFree extends RuntimeException
{
    /**
     * @param  list<string>  $parts  en cuotas: entrando así se abren enteros
     * @param  list<string>  $modules  por módulos: hay que elegir cómo pagan
     */
    public function __construct(public readonly array $parts, public readonly array $modules = [])
    {
        parent::__construct(implode(' ', array_filter([
            $parts === [] ? '' : self::named($parts).' en cuotas. Quien entre con esta lista tendrá todo abierto sin pagar.',
            $modules === [] ? '' : self::named($modules).' por módulos. Elige cómo paga quien entre con esta lista.',
        ])));
    }

    /** @param non-empty-list<string> $courses */
    private static function named(array $courses): string
    {
        return implode(', ', array_map(fn (string $c): string => "«{$c}»", $courses)).(count($courses) === 1 ? ' se vende' : ' se venden');
    }

    public function report(): bool
    {
        return true;
    }

    public function render(): JsonResponse
    {
        return new JsonResponse(['code' => $this->modules === [] ? 'ENTERS_FREE' : 'CHOOSE_CHARGE', 'message' => $this->getMessage()], 409);
    }
}
