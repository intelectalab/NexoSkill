<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Cómo paga quien se matricula a mano en un curso que se vende por módulos. En los demás cursos no cambia nada. */
final readonly class HandPay
{
    /**
     * @param  'MODULES'|'PAID'|'FREE'  $charge  debe sus cuotas, ya pagó todo, o no se le cobra
     * @param  string|null  $method  con qué pagó, si ya pagó
     */
    public function __construct(public string $charge = 'MODULES', public ?string $method = null) {}

    /** Dar algo por pagado o no cobrarlo lo decide quien lleva las ventas. Sin decir nada, se cobra por módulos. */
    public static function of(Request $request, CurrentPerson $person): self
    {
        $request->validate(['charge' => ['nullable', Rule::in(['MODULES', 'PAID', 'FREE'])], 'method' => ['nullable', 'required_if:charge,PAID', 'string', 'max:8']],
            ['charge.*' => 'Elige cómo paga.', 'method.*' => 'Elige cómo pagó.']);
        /** @var 'MODULES'|'PAID'|'FREE' $charge */
        $charge = $request->string('charge')->value() ?: 'MODULES';
        abort_unless($charge === 'MODULES' || self::mayChoose($person), 403, 'Dar un curso por pagado o sin cobro lo hace quien lleva las ventas.');

        return new self($charge, $charge === 'PAID' ? $request->string('method')->value() : null);
    }

    public static function mayChoose(CurrentPerson $person): bool
    {
        return $person->isAdministrator() && $person->may('sales.manage');
    }
}
