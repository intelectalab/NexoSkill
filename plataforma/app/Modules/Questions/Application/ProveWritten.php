<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Modules\Questions\Domain\Variants;
use Closure;
use Illuminate\Validation\ValidationException;

/**
 * Comprueba con el propio motor lo que la IA escribió de matemáticas. Cada pregunta trae un caso resuelto aparte, con
 * números: se ponen esos números en la respuesta escrita con letras y se corrige el caso como si fuera un alumno.
 *
 * @phpstan-import-type Written from WrittenQuestions
 * @phpstan-import-type Version from Judge
 */
final readonly class ProveWritten
{
    /** Los que se comprueban así. Nacen en borrador: los publica quien los revisa. */
    public const array KINDS = ['numeric', 'interval', 'value_set', 'matrix', 'symbolic', 'letter_formula', 'integral', 'multi_stage', 'split_quantity', 'time_function', 'satisfies', 'tangent'];

    private const array OPERATIONS = ['add' => 'Súmalas', 'subtract' => 'Resta la segunda a la primera', 'multiply' => 'Multiplica la primera por la segunda', 'transpose' => 'Halla su transpuesta', 'inverse' => 'Halla su inversa'];

    public function __construct(private QuestionStore $questions, private Judge $judge) {}

    /**
     * Por qué no cuadra, dicho para el docente. Null: cuadra, o es de otro tipo.
     *
     * @param  Written  $question
     */
    public function problem(array $question): ?string
    {
        if (! in_array($question['kind'], self::KINDS, true)) {
            return null;
        }
        $answer = trim($question['example']['answer'] ?? '');
        if ($answer === '') {
            return 'No trae un caso resuelto con números para comprobarla.';
        }
        $given = array_column($question['example']['values'] ?? [], 'value', 'name');
        $with = [];
        foreach ($question['content']['variables'] ?? [] as $i => $variable) {
            $value = $given[$variable['name']] ?? null;
            if (! is_numeric($value)) {
                return "El caso resuelto no dice cuánto vale «{$variable['name']}».";
            }
            $question['content']['variables'][$i] = ['name' => $variable['name'], 'from' => (float) $value, 'to' => (float) $value, 'step' => 1];
            $with[] = "{$variable['name']} = $value";
        }
        try {
            $version = Variants::pick($this->questions->compose(self::written($question), 1, explained: false)['version'], 0);
        } catch (ValidationException $e) {
            return 'El caso resuelto no se puede calcular: '.collect($e->errors())->flatten()->first();
        }
        try {
            $fraction = $this->judge->check($version, self::response($question['kind'], $answer, $version), PHP_INT_MAX)['fraction'];
        } catch (ValidationException) {
            return "No entendemos el caso resuelto: «{$answer}».";
        }

        return $fraction === 1.0 ? null
            : 'No cuadra: '.($with === [] ? '' : 'con '.implode(', ', $with).', ').'su respuesta da '.self::said($this->judge->blank($version)['solution'])." y, resuelta paso a paso, sale $answer.";
    }

    /**
     * Una pregunta con sus números ya puestos, para que otro la resuelva, y con qué se corrige lo que conteste.
     *
     * @param  Written  $question
     * @return array{asked: string, right: Closure(string): bool}
     */
    public function solve(array $question): array
    {
        $version = Variants::pick($this->questions->compose(self::written($question), 1, explained: false)['version'], 1);
        $shown = $this->judge->present($version, 1);
        $asked = (string) $shown['stem'];
        if ($question['kind'] === 'matrix' && $shown['given'] !== []) {
            $asked .= "\n".implode("\n", array_map(self::cells(...), $shown['given'])).(isset(self::OPERATIONS[$shown['operation']]) ? "\n".self::OPERATIONS[$shown['operation']].'.' : '');
        }
        if ($question['kind'] === 'integral') {
            $asked .= "\nIntegra {$shown['integrand']} respecto de {$shown['letter']}.";
        }

        $asked .= match ($question['kind']) {
            'multi_stage' => "\n".implode("\n", array_map(fn (array $s, array $own, int|string $i): string => ((int) $i + 1).". {$s['text']}".($own['unit'] === '' ? '' : " En {$own['unit']}."), $shown['stages'], $version['secret']['stages'], array_keys($shown['stages']))),
            'split_quantity' => "\nEn {$version['secret']['unit']}, con {$shown['decimals']} decimales.",
            'satisfies' => "\nEcuación: {$shown['equation']}".($shown['conditions'] === [] ? '' : '. Condiciones: '.implode('; ', $shown['conditions'])).($shown['constants'] === [] ? '' : '. Constantes: '.implode(', ', $shown['constants'])).'.',
            'tangent' => "\nLa curva es y = {$version['secret']['curve']}, con x de -{$shown['size']} a {$shown['size']}, y la pendiente pedida, {$version['secret']['slope']}.",
            default => '',
        };

        return ['asked' => $asked, 'right' => function (string $answer) use ($version, $question): bool {
            try {
                return trim($answer) !== '' && (float) $this->judge->check($version, self::response($question['kind'], trim($answer), $version), PHP_INT_MAX)['fraction'] === 1.0;
            } catch (ValidationException) {
                return false;
            }
        }];
    }

    /**
     * Una gráfica no se puede escribir en un renglón: de f(t) se comprueba la fórmula, que sale de los mismos datos.
     *
     * @param  Written  $question
     * @return Written
     */
    private static function written(array $question): array
    {
        if ($question['kind'] === 'time_function') {
            $question['content']['ask'] = 'formula';
        }

        return $question;
    }

    /**
     * Lo escrito en un renglón, como lo mandaría la pantalla de ese tipo.
     *
     * @param  Version  $version
     * @return array<string, mixed>
     */
    private static function response(string $kind, string $answer, array $version): array
    {
        $parts = array_map(trim(...), explode(';', $answer));

        return match ($kind) {
            // Cada resultado va en la unidad de su etapa. Si falta uno o sobra, no cuadra
            'multi_stage' => ['stages' => count($parts) !== count($version['prompt']['stages']) ? []
                : array_combine(array_column($version['prompt']['stages'], 'id'), array_map(fn (string $value, array $s): array => ['value' => $value, 'unit' => $s['unit']], $parts, $version['secret']['stages']))],
            'split_quantity' => ['value' => $answer, 'unit' => $version['secret']['unit']],
            'tangent' => is_numeric($answer) && abs((float) $answer) <= $version['prompt']['size'] ? ['x' => (float) $answer] : [],
            'numeric' => ['value' => $answer],
            'matrix' => ['cells' => array_map(fn (string $row): array => array_map(trim(...), explode(',', $row)), explode(';', trim($answer, " \n[]")))],
            'integral' => ['text' => preg_match('/\+\s*C\s*$/', $answer) === 1 ? $answer : "$answer + C"],
            default => ['text' => $answer],
        };
    }

    /** @param array<string, mixed> $solution */
    private static function said(array $solution): string
    {
        if (isset($solution['stages'])) {
            return implode('; ', $solution['stages']);
        }

        return isset($solution['cells']) ? self::cells($solution['cells']) : (string) ($solution['text'] ?? $solution['formula'] ?? $solution['value'] ?? (is_array($solution['x'] ?? null) ? implode(' o ', $solution['x']) : ''));
    }

    /** @param list<list<string>> $cells */
    private static function cells(array $cells): string
    {
        return '['.implode('; ', array_map(fn (array $row): string => implode(', ', $row), $cells)).']';
    }
}
