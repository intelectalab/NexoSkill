<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\ErrorKey;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Pieces;
use App\Modules\Questions\Domain\Salvages;
use App\Shared\Text\Marks;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Muestra y corrige. Lo usan el alumno y la vista previa del docente: así los dos ven lo mismo.
 * La versión llega ya con los números de su semilla: Variants::pick().
 *
 * @phpstan-type Version array{kind: string, prompt: array<string, mixed>, secret: array<string, mixed>, feedback: array<string, string>, hint: string, explanation: string}
 */
final readonly class Judge
{
    public function __construct(private MathService $math) {}

    /**
     * @param  Version  $version
     * @return array<string, mixed>
     */
    public function present(array $version, int $seed): array
    {
        return [
            'stem' => $version['prompt']['stem'],
            ...(isset($version['prompt']['case']) ? ['case' => $version['prompt']['case']] : []),
            ...(isset($version['prompt']['figures']) ? ['figures' => array_map(fn (array $f): array => ['image' => $f['image']], $version['prompt']['figures'])] : []),
            ...KindCatalog::get($version['kind'])->present($version['prompt'], $version['secret'], new Randomizer(new Mt19937($seed))),
        ];
    }

    /**
     * @param  Version  $version
     * @param  array<array-key, mixed>  $raw
     * @param  int|null  $tries  cuántas oportunidades tiene; null: las de su tipo
     * @return array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}
     *
     * @throws ValidationException si está vacía o no corresponde: no gasta el intento
     */
    public function check(array $version, array $raw, int $try, ?int $tries = null): array
    {
        $kind = KindCatalog::get($version['kind']);

        $response = self::orReject(fn (): array => $kind->read($version['prompt'], $raw) ?? throw new InvalidResponse('Responde antes de comprobar.'));
        if ($kind instanceof Calculated) {
            $results = [];
            foreach ($kind->toCheck($version['prompt'], $version['secret'], $response) as $name => [$job, $data]) {
                try {
                    $results[$name] = $this->math->run($job, $data);
                } catch (FormulaError $e) {
                    throw ValidationException::withMessages(['response' => ($name === '' ? '' : "$name: ").$e->getMessage().' No gastaste el intento.']);
                }
            }
            $response = self::orReject(fn (): array => $kind->checked($response, $results));
        }

        return $this->verdict($version, $response, $try, $tries);
    }

    /**
     * ¿Lo que lleva escrito ya cuenta como respuesta? Null si todavía no respondió nada.
     *
     * @param  Version  $version
     * @param  array<array-key, mixed>  $raw
     * @return array{problem: string|null}|null
     */
    public function draft(array $version, array $raw): ?array
    {
        try {
            return KindCatalog::get($version['kind'])->read($version['prompt'], $raw) === null ? null : ['problem' => null];
        } catch (InvalidResponse $e) {
            return ['problem' => $e->getMessage()];
        }
    }

    /**
     * Corrige lo que quedó escrito al cerrar un cuestionario: aquí ya no se puede pedir que lo complete.
     *
     * @param  Version  $version
     * @param  array<array-key, mixed>  $raw
     * @return array{response: array<array-key, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}
     */
    public function last(array $version, array $raw): array
    {
        try {
            return $this->check($version, $raw, PHP_INT_MAX);
        } catch (ValidationException $e) {
            $kind = KindCatalog::get($version['kind']);
            if ($kind instanceof Salvages) {
                [$prompt, $raw] = $kind->salvage($version['prompt'], $raw);

                return $this->check([...$version, 'prompt' => $prompt], $raw, PHP_INT_MAX);
            }

            // No se comprobó: una grabación inventada chocaría con la de otra respuesta y dejaría el intento sin corregir
            return ['response' => array_diff_key($raw, ['recording' => true, 'url' => true]), 'fraction' => 0.0, 'closed' => true, 'result' => [
                'state' => 'WRONG', 'fraction' => 0.0, 'feedback' => [str_replace(' No gastaste el intento.', '', $e->getMessage())], 'solution' => $kind->solution($version['secret']), 'explanation' => $version['explanation'], ...self::owed($version),
            ]];
        }
    }

    /**
     * La respuesta correcta de una pregunta que quedó en blanco.
     *
     * @param  Version  $version
     * @return array<string, mixed>
     */
    public function blank(array $version): array
    {
        return ['state' => 'WRONG', 'fraction' => 0.0, 'feedback' => [], 'solution' => KindCatalog::get($version['kind'])->solution($version['secret']), 'explanation' => $version['explanation'], ...self::owed($version)];
    }

    /**
     * El tablero de un juego terminado se corrige igual que una respuesta.
     *
     * @param  Version  $version
     * @param  array<string, mixed>  $response  ya comprobada
     * @return array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}
     */
    public function verdict(array $version, array $response, int $try, ?int $tries = null): array
    {
        $kind = KindCatalog::get($version['kind']);
        $fraction = $kind->grade($version['prompt'], $version['secret'], $response);
        $said = array_intersect_key($version['feedback'], array_flip($kind instanceof Pieces ? $kind->missed($version['prompt'], $version['secret'], $response) : $kind->mistakes($version['secret'], $response)));
        if ($kind instanceof Pieces) {
            $said = array_combine(array_keys($said), array_map(fn (string $id): string => self::about($kind->nameOf($version['prompt'], $id), $said[$id]), array_keys($said)));
        }
        // El mensaje de un error típico espera a que la pregunta se cierre; el de una etapa o un inciso se muestra en su sitio
        $late = array_filter($said, ErrorKey::waits(...), ARRAY_FILTER_USE_KEY);
        $notes = array_filter($late, fn (string $key): bool => ErrorKey::part($key) !== null, ARRAY_FILTER_USE_KEY);
        $notes = array_combine(array_map(fn (string $key): string => (string) ErrorKey::part($key), array_keys($notes)), $notes);
        $feedback = array_values(array_diff_key($said, $late));
        if ($kind instanceof Explains && ($fraction === null || $fraction < 1)) {
            $feedback = [...$feedback, ...$kind->explain($version['prompt'], $version['secret'], $response)];
        }

        // Primer fallo con otra oportunidad: la pista y su error, nunca cuál era la correcta
        if ($fraction !== null && $fraction < 1 && $try < ($tries ?? $kind->tries($version['prompt']))) {
            return ['response' => $response, 'fraction' => $fraction, 'closed' => false, 'result' => [
                'state' => 'RETRY', 'fraction' => round($fraction, 5), 'feedback' => $feedback, 'hint' => $version['hint'],
                'discarded' => in_array($version['kind'], ['single', 'audio_single', 'compare_slider', 'heart_sound', 'param_single', 'surface_3d'], true) ? [$response['selected']] : [],
            ]];
        }

        return ['response' => $response, 'fraction' => $fraction, 'closed' => true, 'result' => [
            'state' => match (true) {
                $fraction === null => 'SENT',
                $fraction >= 1 => 'CORRECT',
                $fraction > 0 => 'PARTIAL',
                default => 'WRONG',
            },
            'fraction' => $fraction === null ? null : round($fraction, 5),
            'feedback' => [...array_values(array_filter($late, fn (string $key): bool => ErrorKey::part($key) === null, ARRAY_FILTER_USE_KEY)), ...$feedback],
            ...($notes === [] ? [] : ['notes' => $notes]),
            'solution' => $kind->solution($version['secret']),
            'explanation' => $version['explanation'], ...self::owed($version),
        ]];
    }

    /**
     * Cómo quedó una sola pieza, sin comprobar la pregunta. Solo donde queda otra oportunidad: con una, decirlo sería dar la
     * respuesta antes de tiempo.
     *
     * @param  Version  $version
     * @param  int  $missed  cuántas ya se le dijo que no iban
     * @return array{right: bool, feedback: string, hint: string}|null null si aquí no se dice
     */
    public function piece(array $version, string $piece, string $target, int $missed = 0): ?array
    {
        $kind = KindCatalog::get($version['kind']);
        if (! $kind instanceof Pieces || $kind->tries($version['prompt']) < 2) {
            return null;
        }
        // Con uno o dos lugares, fallar ya dice dónde va: después del primer fallo no se dice más. Con más lugares, uno menos que ellos
        if ($missed >= max(1, $kind->places($version['prompt']) - 1)) {
            return null;
        }
        $right = $kind->fits($version['prompt'], $version['secret'], $piece, $target);

        return $right === null ? null : ['right' => $right, 'feedback' => $right ? '' : ($version['feedback'][$piece] ?? ''), 'hint' => $right ? '' : $version['hint']];
    }

    /**
     * A quién se deben las imágenes de las pistas, completo: antes de cerrar, la dirección podría decir la respuesta.
     *
     * @param  Version  $version
     * @return array{owed?: list<array{image: array{id: string, ratio: float}}>}
     */
    private static function owed(array $version): array
    {
        $owed = QuestionImages::owed([$version['prompt'], $version['secret']]);

        return $owed === [] ? [] : ['owed' => $owed];
    }

    /** De cuál se habla: con varias mal puestas, un audio solo no lo dice. */
    private static function about(string $name, string $said): string
    {
        $name = trim(str_replace(['*', '`', "\n"], ' ', $name));

        return $name === '' ? $said : "**$name:**".(Marks::embeds(strtok($said, "\n") ?: '') === [] ? ' ' : "\n\n").$said;
    }

    /**
     * Hace una jugada en un juego.
     *
     * @param  Version  $version
     * @param  array<string, mixed>|null  $state  null: todavía no hay tablero
     * @param  array<array-key, mixed>|null  $move  null: solo mirar
     * @return array{state: array<string, mixed>, view: array<string, mixed>, over: bool}
     *
     * @throws ValidationException si la jugada no se puede hacer
     */
    public function play(array $version, ?array $state, ?array $move, int $seed, int $now): array
    {
        $game = self::game($version);
        [$prompt, $secret] = [$version['prompt'], $version['secret']];
        $state ??= $game->start($secret, $seed);
        if ($move !== null && ! $game->over($state)) {
            $state = self::orReject(fn (): array => $game->move($prompt, $secret, $state, $move, $seed, $now));
        }

        return ['state' => $state, 'view' => $game->view($prompt, $secret, $state, $seed, $now), 'over' => $game->over($state)];
    }

    /** @param Version $version */
    public static function isGame(array $version): bool
    {
        return KindCatalog::get($version['kind']) instanceof Game;
    }

    /** @param Version $version */
    private static function game(array $version): Game
    {
        $kind = KindCatalog::get($version['kind']);

        return $kind instanceof Game ? $kind : abort(404);
    }

    /**
     * @template T
     *
     * @param  \Closure(): T  $work
     * @return T
     */
    private static function orReject(\Closure $work): mixed
    {
        try {
            return $work();
        } catch (InvalidResponse $e) {
            throw ValidationException::withMessages(['response' => $e->getMessage()]);
        }
    }
}
