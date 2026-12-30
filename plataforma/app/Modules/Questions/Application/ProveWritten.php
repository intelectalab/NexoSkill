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
    public const array KINDS = ['numeric', 'interval', 'value_set', 'matrix', 'symbolic', 'letter_formula', 'integral'];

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
            $version = Variants::pick($this->questions->compose($question, 1, explained: false)['version'], 0);
        } catch (ValidationException $e) {
            return 'El caso resuelto no se puede calcular: '.collect($e->errors())->flatten()->first();
        }
        try {
            $fraction = $this->judge->check($version, self::response($question['kind'], $answer), PHP_INT_MAX)['fraction'];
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
        $version = Variants::pick($this->questions->compose($question, 1, explained: false)['version'], 1);
        $shown = $this->judge->present($version, 1);
        $asked = (string) $shown['stem'];
        if ($question['kind'] === 'matrix' && $shown['given'] !== []) {
            $asked .= "\n".implode("\n", array_map(self::cells(...), $shown['given'])).(isset(self::OPERATIONS[$shown['operation']]) ? "\n".self::OPERATIONS[$shown['operation']].'.' : '');
        }
        if ($question['kind'] === 'integral') {
            $asked .= "\nIntegra {$shown['integrand']} respecto de {$shown['letter']}.";
        }

        return ['asked' => $asked, 'right' => function (string $answer) use ($version, $question): bool {
            try {
                return trim($answer) !== '' && (float) $this->judge->check($version, self::response($question['kind'], trim($answer)), PHP_INT_MAX)['fraction'] === 1.0;
            } catch (ValidationException) {
                return false;
            }
        }];
    }

    /**
     * Lo escrito en un renglón, como lo mandaría la pantalla de ese tipo.
     *
     * @return array<string, mixed>
     */
    private static function response(string $kind, string $answer): array
    {
        return match ($kind) {
            'numeric' => ['value' => $answer],
            'matrix' => ['cells' => array_map(fn (string $row): array => array_map(trim(...), explode(',', $row)), explode(';', trim($answer, " \n[]")))],
            'integral' => ['text' => preg_match('/\+\s*C\s*$/', $answer) === 1 ? $answer : "$answer + C"],
            default => ['text' => $answer],
        };
    }

    /** @param array<string, mixed> $solution */
    private static function said(array $solution): string
    {
        return isset($solution['cells']) ? self::cells($solution['cells']) : (string) ($solution['text'] ?? $solution['formula'] ?? $solution['value'] ?? '');
    }

    /** @param list<list<string>> $cells */
    private static function cells(array $cells): string
    {
        return '['.implode('; ', array_map(fn (array $row): string => implode(', ', $row), $cells)).']';
    }
}
