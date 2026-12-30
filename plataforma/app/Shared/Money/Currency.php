<?php

declare(strict_types=1);

namespace App\Shared\Money;

/** Cómo se escribe cada moneda. Se guarda siempre con dos decimales; donde no se usan centavos, se redondea al mostrar. */
enum Currency: string
{
    case Sol = 'PEN';
    case Dollar = 'USD';
    case Argentina = 'ARS';
    case Bolivia = 'BOB';
    case Chile = 'CLP';
    case Colombia = 'COP';
    case CostaRica = 'CRC';
    case Dominicana = 'DOP';
    case Euro = 'EUR';
    case Guatemala = 'GTQ';
    case Honduras = 'HNL';
    case Mexico = 'MXN';
    case Nicaragua = 'NIO';
    case Paraguay = 'PYG';
    case Uruguay = 'UYU';
    case Venezuela = 'VES';

    public function symbol(): string
    {
        return match ($this) {
            self::Sol => 'S/', self::Dollar => 'US$', self::Bolivia => 'Bs', self::CostaRica => '₡', self::Dominicana => 'RD$', self::Euro => '€', self::Guatemala => 'Q',
            self::Honduras => 'L', self::Nicaragua => 'C$', self::Paraguay => '₲', self::Uruguay => '$U', self::Venezuela => 'Bs.',
            self::Argentina, self::Chile, self::Colombia, self::Mexico => '$',
        };
    }

    public function decimals(): int
    {
        return match ($this) {
            self::Chile, self::Colombia, self::Paraguay => 0,
            default => 2,
        };
    }

    /** Lo más que puede costar algo, para que un cero de más no se guarde. En pesos los números son más largos. */
    public function most(): int
    {
        return in_array($this, [self::Sol, self::Dollar, self::Euro], true) ? 99999 : 99999999;
    }

    /** «S/ 1,250.00» en el Perú, «$ 1.250,00» en la Argentina. */
    public function write(string|float|int $amount): string
    {
        [$point, $thousands] = in_array($this, [self::Sol, self::Dollar, self::Mexico, self::Guatemala, self::Honduras, self::Nicaragua, self::Dominicana], true) ? ['.', ','] : [',', '.'];

        return $this->symbol().' '.number_format((float) $amount, $this->decimals(), $point, $thousands);
    }
}
