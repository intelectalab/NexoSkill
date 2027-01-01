<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Cómo paga quien entra sin comprar, a mano o con la clave, a un curso que se vende por módulos. En los demás cursos no cambia nada. */
final readonly class HandPay
{
    /**
     * @param  'MODULES'|'UNTIL'|'PAID'|'FREE'  $charge  debe sus cuotas, ya pagó hasta una de ellas, ya pagó todo, o no se le cobra
     * @param  string|null  $method  con qué pagó, si ya pagó
     * @param  bool  $alone  entró por su cuenta, con la clave: la orden es suya
     * @param  int  $paid  con UNTIL, cuántos de los primeros pagos hizo; 1 es solo el inicial
     * @param  string|null  $receipt  el comprobante que adjuntó quien matricula
     */
    public function __construct(public string $charge = 'MODULES', public ?string $method = null, public bool $alone = false, public int $paid = 0, public ?string $receipt = null) {}

    /** Dar algo por pagado o no cobrarlo lo decide quien lleva las ventas. Sin decir nada, se cobra por módulos. */
    public static function of(Request $request, CurrentPerson $person): self
    {
        $request->validate(['charge' => ['nullable', Rule::in(['MODULES', 'UNTIL', 'PAID', 'FREE'])], 'method' => ['nullable', 'required_if:charge,PAID,UNTIL', 'string', 'max:8'], 'paid' => ['nullable', 'required_if:charge,UNTIL', 'integer', 'between:1,12'], 'receipt' => ['nullable', 'uuid']],
            ['charge.*' => 'Elige cómo paga.', 'method.*' => 'Elige cómo pagó.', 'paid.*' => 'Elige hasta qué cuota pagó.', 'receipt.*' => 'Sube el comprobante otra vez.']);
        /** @var 'MODULES'|'UNTIL'|'PAID'|'FREE' $charge */
        $charge = $request->string('charge')->value() ?: 'MODULES';
        abort_unless($charge === 'MODULES' || self::mayChoose($person), 403, 'Dar un curso por pagado o sin cobro lo hace quien lleva las ventas.');
        $isPaid = in_array($charge, ['PAID', 'UNTIL'], true);

        return new self($charge, $isPaid ? $request->string('method')->value() : null, paid: $charge === 'UNTIL' ? $request->integer('paid') : 0, receipt: $isPaid ? ($request->string('receipt')->value() ?: null) : null);
    }

    public static function mayChoose(CurrentPerson $person): bool
    {
        return $person->isAdministrator() && $person->may('sales.manage');
    }
}
