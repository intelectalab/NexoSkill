<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Un curso corto ya escrito, para conocer la herramienta sin gastar créditos. */
final class CourseExample
{
    /** @return array{title: string, summary: string, topics: list<array{title: string, aim: string, text: string, questions: list<array<string, mixed>>}>} */
    public static function of(bool $story): array
    {
        return $story
            ? ['title' => 'Los animales de la granja', 'summary' => 'Escuchan, reconocen y cuidan a los animales.', 'topics' => [
                ['title' => 'La gallina y sus pollitos', 'aim' => 'Cuentan hasta cinco.', 'text' => <<<'TEXT'
La gallina tiene cinco pollitos.

Uno. Dos. Tres. Cuatro. ¡Cinco!

Llueve. Mamá abre sus alas.

Todos caben debajo. Qué calientitos.
TEXT,
                    'questions' => []],
                ['title' => 'La vaca Lola', 'aim' => 'Reconocen qué come y qué nos da.', 'text' => <<<'TEXT'
Lola es una vaca grande.

Come pasto verde todo el día.

En la mañana nos da leche.

«Muuu», dice Lola. Y tú, ¿cómo dices?
TEXT,
                    'questions' => []],
            ]]
            : ['title' => 'Manejo del presupuesto personal', 'summary' => 'Ordena tus ingresos, recorta gastos y arma un fondo para imprevistos.', 'topics' => [
                ['title' => 'Saber a dónde va tu dinero', 'aim' => 'Registra y agrupa tus gastos de un mes.', 'text' => <<<'TEXT'
La mayoría recuerda el alquiler y olvida los gastos chicos. Juntos, esos gastos pueden pesar más que un recibo.

## Cómo registrarlos

- Anota cada gasto el mismo día.
- Agrúpalos: casa, comida, transporte, deudas y gustos.
- Al cerrar el mes, suma cada grupo.

## Un ejemplo

Rosa gasta S/ 8 diarios en la calle. En 22 días son S/ 176: casi lo mismo que su recibo de luz y agua.

## Para aplicar

Empieza hoy con una nota en tu celular. No cambies nada todavía: primero mira.
TEXT,
                    'questions' => [
                        ['kind' => 'single', 'stem' => 'Rosa gasta S/ 8 al día durante 22 días. ¿Cuánto gasta en total?', 'options' => [['text' => 'S/ 160', 'correct' => false, 'why' => ''], ['text' => 'S/ 30', 'correct' => false, 'why' => ''], ['text' => 'S/ 220', 'correct' => false, 'why' => ''], ['text' => 'S/ 176', 'correct' => true, 'why' => '']], 'explanation' => '8 × 22 = 176.'],
                        ['kind' => 'tf', 'statement' => 'Conviene anotar los gastos recién al final del mes.', 'value' => false, 'explanation' => 'Al final del mes ya se olvidaron los gastos chicos.'],
                        ['kind' => 'multi', 'stem' => '¿Cuáles son gastos que se repiten cada mes?', 'options' => [['text' => 'Alquiler', 'correct' => true, 'why' => ''], ['text' => 'Recibo de luz', 'correct' => true, 'why' => ''], ['text' => 'Un regalo de cumpleaños', 'correct' => false, 'why' => ''], ['text' => 'Pasajes al trabajo', 'correct' => true, 'why' => '']], 'explanation' => 'El regalo es ocasional.'],
                    ]],
                ['title' => 'Un presupuesto que sí se cumple', 'aim' => 'Reparte lo que ganas antes de gastarlo.', 'text' => <<<'TEXT'
Un presupuesto reparte el dinero antes de gastarlo, no después.

## Tres pasos

- Separa primero lo fijo: casa, recibos y deudas.
- Decide cuánto irá al ahorro.
- Lo que queda es para comida, transporte y gustos.

## Un ejemplo

Luis gana S/ 1,800. Paga S/ 900 fijos y separa S/ 180 de ahorro. Le quedan S/ 720, o S/ 180 por semana.

## Para aplicar

Divide lo que queda entre cuatro. Es más fácil cuidar una semana que un mes.
TEXT,
                    'questions' => [
                        ['kind' => 'single', 'stem' => 'Luis gana S/ 1,800, paga S/ 900 fijos y ahorra S/ 180. ¿Cuánto le queda?', 'options' => [['text' => 'S/ 720', 'correct' => true, 'why' => ''], ['text' => 'S/ 900', 'correct' => false, 'why' => ''], ['text' => 'S/ 1,080', 'correct' => false, 'why' => ''], ['text' => 'S/ 620', 'correct' => false, 'why' => '']], 'explanation' => '1,800 − 900 − 180 = 720.'],
                        ['kind' => 'tf', 'statement' => 'El ahorro se separa antes de gastar en gustos.', 'value' => true, 'explanation' => 'Si se deja para el final, casi nunca sobra.'],
                    ]],
                ['title' => 'Fondo para imprevistos', 'aim' => 'Calcula cuánto guardar y cada cuánto.', 'text' => <<<'TEXT'
Un fondo para imprevistos evita endeudarse cuando se malogra algo o falta el trabajo.

## Cuánto

Una meta razonable para empezar es juntar un mes de gastos fijos. Después puedes ampliarla.

## Un ejemplo

Ana tiene S/ 600 de gastos fijos. Si guarda S/ 50 por semana, llega en 12 semanas.

## Para aplicar

Guárdalo aparte de tu cuenta de todos los días, para no gastarlo sin darte cuenta.
TEXT,
                    'questions' => [
                        ['kind' => 'single', 'stem' => 'Ana quiere juntar S/ 600 guardando S/ 50 por semana. ¿Cuántas semanas necesita?', 'options' => [['text' => '10', 'correct' => false, 'why' => ''], ['text' => '6', 'correct' => false, 'why' => ''], ['text' => '24', 'correct' => false, 'why' => ''], ['text' => '12', 'correct' => true, 'why' => '']], 'explanation' => '600 ÷ 50 = 12.'],
                        ['kind' => 'tf', 'statement' => 'Conviene guardar el fondo junto al dinero del día a día.', 'value' => false, 'explanation' => 'Aparte es más difícil gastarlo por descuido.'],
                    ]],
            ]];
    }
}
