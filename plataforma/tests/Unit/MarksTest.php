<?php

declare(strict_types=1);

use App\Shared\Text\Marks;

const SOME_FILE = '01234567-89ab-7def-8123-456789abcdef';

it('un correo o un aviso no lleva marcas', function (string $text, string $plain): void {
    expect(Marks::plain($text))->toBe($plain);
})->with([
    ["# Reunión\n\nEs **muy** *importante*, a{*sí*} {_ya_}", "Reunión\n\nEs muy importante, así ya"],
    ['Mira [esto](https://a.pe/x) y [la tarea](curso:'.SOME_FILE.')', 'Mira esto (https://a.pe/x) y la tarea'],
    ["Antes\n\n![Un plano](imagen:".SOME_FILE." mediana centro \"Ana\")\n\n[[archivo:".SOME_FILE.'|guía.pdf]]', "Antes\n\nUn plano\n\nguía.pdf"],
    ["::: aviso\nTrae `x^2`\n:::\n\n| a | b |\n|---|---|\n| c | d{br}e |", "Trae x^2\n\na | b\nc | d\ne"],
    ["::: aviso correcto\nBien\n:::\n\n[[sitio:https://padlet.com/embed/abc]]", "Bien\n\nhttps://padlet.com/embed/abc"],
    ['5 * 3 = 15 y \*tal cual\*', '5 * 3 = 15 y *tal cual*'],
    ["> Cita\n>\n> Dos", "Cita\n\nDos"],
    ["Halla \\(\\frac{a*b}{2}\\)\n\n[[figura 1]]\n\n¿Cuál es?", "Halla fórmula\n\n¿Cuál es?"],
]);

it('sabe qué archivos muestra un texto', function (): void {
    $image = '![x](imagen:'.SOME_FILE.' chica centro)';
    expect(Marks::shows($image, SOME_FILE))->toBeTrue()
        ->and(Marks::shows('[[audio:'.SOME_FILE.'|voz]]', SOME_FILE))->toBeTrue()
        ->and(Marks::shows('Solo el número: '.SOME_FILE, SOME_FILE))->toBeFalse();
});

it('separa lo subido de lo enlazado, y a la IA solo le llega el texto con el nombre de cada cosa', function (): void {
    $text = "Mira \\(x\\).\n\n[[audio:".SOME_FILE."|voz.mp3]]\n\n[[video:".SOME_FILE."|clase.mp4]]\n\n[[audio:https://cdn.test/a.mp3|otra voz]]\n\n[[video:https://youtu.be/abcdefghijk]]";
    expect(Marks::embeds($text))->toHaveCount(4)->and(Marks::files($text))->toBe([SOME_FILE])
        ->and(Marks::links($text))->toBe(['https://cdn.test/a.mp3', 'https://youtu.be/abcdefghijk'])
        ->and(Marks::named($text))->toBe("Mira \\(x\\).\n\nvoz.mp3\n\nclase.mp4\n\notra voz\n\nhttps://youtu.be/abcdefghijk")
        ->and(Marks::plain('[[video:'.SOME_FILE.'|clase.mp4]]'))->toBe('clase.mp4')
        ->and(Marks::shows('[[video:'.SOME_FILE.'|clase.mp4]]', SOME_FILE))->toBeTrue()
        // Escrito en medio de una frase es texto
        ->and(Marks::embeds('Usa [[audio:x|y]] así'))->toBe([]);
});
