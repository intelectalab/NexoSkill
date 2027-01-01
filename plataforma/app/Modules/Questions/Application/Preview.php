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
        'piece' => ['nullable', 'array'], 'piece.id' => ['required_with:piece', 'string', 'max:40'], 'piece.to' => ['nullable', 'string', 'max:40'],
        'moves' => ['array', 'list', 'max:600'], 'moves.*.move' => ['present', 'array'], 'moves.*.at' => ['required', 'integer', 'min:0']];

    public function __construct(private QuestionStore $questions, private Judge $judge, private Banks $banks) {}

    /**
     * Una ya guardada, con su respuesta: para leerla sin abrir el formulario.
     *
     * @param  int  $number  cuál de sus versiones con otros números, desde 1. Si no la hay, da la vuelta
     * @param  Closure(array<string, mixed>): array<string, mixed>  $link  pone los enlaces a sus archivos
     * @return array<string, mixed>
     */
    public function look(string $questionId, int $number, bool $published, Closure $link): array
    {
        ['place' => $place, 'version' => $version] = $this->questions->look($questionId, $published);
        $versions = max(1, count($version['secret']['variants'] ?? []));
        $seed = ($number - 1) % $versions;
        $version = Variants::pick($version, $seed);

        return [
            'id' => $questionId, 'kind' => $version['kind'], 'prompt' => $link($this->judge->present($version, $seed)),
            ...(Judge::isGame($version) ? ['board' => ['turn' => 0, ...$link($this->judge->play($version, null, null, $seed, 0)['view'])]] : []),
            'solution' => $link($this->judge->blank($version)['solution']), 'explanation' => $version['explanation'], 'hint' => $version['hint'],
            'topic' => $place->topic, 'level' => $place->complexity_level, 'status' => $place->status,
            'number' => $seed + 1, 'versions' => $versions,
            // De qué banco es, para poder abrirla en su formulario
            'course_id' => $place->course_id, 'can_change' => $this->banks->canChange($place->course_id, $place->created_by),
        ];
    }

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

            return [...$shown, 'board' => ['turn' => count($moves), ...$link($played['view'])], 'result' => $played['over'] ? $link($this->judge->verdict($version, $played['state'], 1)['result']) : null];
        }

        if ($request->filled('piece.id')) {
            return [...$shown, 'result' => null, 'piece' => $this->judge->piece($version, $request->string('piece.id')->value(), $request->string('piece.to')->value())];
        }

        /** @var array<array-key, mixed>|null $response */
        $response = $request->input('response');

        return [...$shown, 'result' => $response === null ? null : $link($this->judge->check($version, $response, max(1, $request->integer('try', 1)))['result'])];
    }
}
