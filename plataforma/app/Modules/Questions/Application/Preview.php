<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\Variants;
use Closure;
use Illuminate\Http\Request;

/** Una pregunta como la recibe un alumno, corregida por el mismo motor. No guarda nada: la misma semilla da las mismas opciones. */
final readonly class Preview
{
    public const array RULES = ['seed' => ['required', 'integer', 'between:1,2000000000'], 'response' => ['nullable', 'array'], 'try' => ['nullable', 'integer', 'between:1,2'],
        'moves' => ['array', 'list', 'max:600'], 'moves.*.move' => ['present', 'array'], 'moves.*.at' => ['required', 'integer', 'min:0']];

    public function __construct(private QuestionStore $questions, private Judge $judge) {}

    /**
     * @param  Closure(array<string, mixed>): void  $check  si puede usar los archivos que nombra
     * @param  Closure(array<string, mixed>): array<string, mixed>  $link  pone los enlaces a sus archivos
     * @param  array<string, mixed>|null  $input  null: lo que escribió el docente en la petición
     * @return array<string, mixed>
     */
    public function of(Request $request, Closure $check, Closure $link, ?array $input = null): array
    {
        $seed = $request->integer('seed');
        $version = Variants::pick($this->questions->compose($input ?? $request->all(), $seed, $input !== null || ! $request->boolean('unexplained'))['version'], $seed);
        $check($version);
        $shown = ['kind' => $version['kind'], 'prompt' => $link($this->judge->present($version, $seed))];

        if (Judge::isGame($version)) {
            /** @var list<array{move: array<array-key, mixed>, at: int}> $moves */
            $moves = $request->input('moves', []);
            $played = $this->judge->play($version, null, null, $seed, 0);
            foreach ($moves as $move) {
                $played = $this->judge->play($version, $played['state'], $move['move'], $seed, (int) $move['at']);
            }

            return [...$shown, 'board' => ['turn' => count($moves), ...$link($played['view'])], 'result' => $played['over'] ? $this->judge->verdict($version, $played['state'], 1)['result'] : null];
        }

        /** @var array<array-key, mixed>|null $response */
        $response = $request->input('response');

        return [...$shown, 'result' => $response === null ? null : $this->judge->check($version, $response, max(1, $request->integer('try', 1)))['result']];
    }
}
