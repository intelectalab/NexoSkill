<?php

declare(strict_types=1);

use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;

const MAIL_IMAGE = '01234567-89ab-7def-8123-456789abcdef';

it('un correo lleva negrita, cursiva, listas, enlaces e imágenes, y nada más', function (string $text, string $html): void {
    $made = MailText::html($text, '#0b5fb3', fn (string $id): string => "https://a.pe/$id.png");
    expect((string) preg_replace('/ (style|width)="[^"]*"/', '', $made))->toBe($html);
})->with([
    ["Hola **Ana**\nya *llegó*\n\nAdiós", '<p>Hola <strong>Ana</strong><br>ya <em>llegó</em></p><p>Adiós</p>'],
    ["- uno\n- **dos**", '<ul><li>uno</li><li><strong>dos</strong></li></ul>'],
    ["1. uno\n2. dos", '<ol><li>uno</li><li>dos</li></ol>'],
    ['Entra [aquí](https://a.pe/x?a=1&b=2)', '<p>Entra <a href="https://a.pe/x?a=1&amp;b=2">aquí</a></p>'],
    ['![Un <b>"patio"</b>](imagen:'.MAIL_IMAGE.' mediana centro)', '<p><img src="https://a.pe/'.MAIL_IMAGE.'.png" alt="Un &lt;b&gt;&quot;patio&quot;&lt;/b&gt;"></p>'],
    ['<script>alert(1)</script> [x](javascript:alert(1)) [y](https://a.pe/"onclick="x)', '<p>&lt;script&gt;alert(1)&lt;/script&gt; [x](javascript:alert(1)) [y](https://a.pe/&quot;onclick=&quot;x)</p>'],
]);

it('un dato con signos no abre una negrita ni un enlace', function (): void {
    $name = 'C* y [Java](https://malo.pe) **ya** {x}';
    $text = 'Entra a **'.MailText::literal($name).'**';
    expect((string) preg_replace('/ style="[^"]*"/', '', MailText::html($text, '#000000', fn (): string => '')))->toBe("<p>Entra a <strong>$name</strong></p>")
        ->and(Marks::plain($text))->toBe("Entra a $name");
});

it('sobre el color de la institución se escribe con lo que se lee', function (string $color, string $ink): void {
    expect((new MailBrand('x', $color))->ink())->toBe($ink);
})->with([['#0b5fb3', '#ffffff'], ['#ffd400', '#1c1c1c'], ['#000000', '#ffffff'], ['#ffffff', '#1c1c1c']]);
