<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\LiveWriting;
use App\Modules\Questions\Application\Import\Found;
use App\Modules\Questions\Application\Import\ImportQuestions;
use App\Modules\Questions\Application\Import\QuestionText;
use App\Modules\Questions\Application\Import\Wanted;
use App\Modules\Questions\Domain\OptionOrder;
use App\Shared\Files\UnreadableFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class WriteLive implements LiveWriting
{
    /** La categoría del banco del curso donde quedan, para encontrarlas después. */
    private const string TOPIC = 'Partidas en vivo';

    public function __construct(private Banks $banks, private ImportQuestions $import) {}

    public function look(string $courseId, string $text, array $cards = []): array
    {
        [$found, $problems] = self::all($text, $cards);
        $ready = 0;
        if ($found !== []) {
            $seen = $this->run($courseId, $found, save: false);
            $ready = count($seen['ready']) + count(self::known($seen['repeats']));
            foreach ($seen['errors'] as $e) {
                $problems[] = ['line' => $e['line'], 'name' => $e['name'], 'message' => $e['message']];
            }
        }
        usort($problems, fn (array $a, array $b): int => $a['line'] <=> $b['line']);

        return ['ready' => $ready, 'problems' => $problems];
    }

    public function keep(string $courseId, string $text, array $cards = []): array
    {
        [$found] = self::all($text, $cards);
        if ($found === []) {
            return [];
        }
        $seen = $this->run($courseId, $found, save: true);
        foreach ($seen['errors'] as $e) {
            // La del formulario no se pierde sin decirlo
            if ($e['line'] === null && $e['number'] <= count($cards)) {
                throw ValidationException::withMessages(['cards.'.($e['number'] - 1) => $e['message']]);
            }
        }
        /** @var array<string, string> $versions */
        $versions = DB::table('question_versions')->whereIn('question_id', array_column($seen['ready'], 'id'))->pluck('id', 'question_id')->all();
        $kept = self::known($seen['repeats']);
        foreach ($seen['ready'] as $q) {
            $kept[(int) $q['number']] = $versions[(string) $q['id']];
        }
        ksort($kept);

        return array_values(array_unique($kept));
    }

    /**
     * @param  non-empty-list<Found>  $found
     * @return array{ready: list<array<string, mixed>>, errors: list<array{number: int, line: int|null, name: string, message: string, before: string}>, repeats: list<array{number: int, line: int|null, name: string, version: string}>}
     */
    private function run(string $courseId, array $found, bool $save): array
    {
        return ($this->import)($this->banks->idFor($courseId), $found, new Wanted(save: $save, topic: self::TOPIC, source: self::TOPIC));
    }

    /**
     * Las que ya están en el banco. La que se escribió dos veces en el mismo cuadro no cuenta otra vez.
     *
     * @param  list<array{number: int, line: int|null, name: string, version: string}>  $repeats
     * @return array<int, string>
     */
    private static function known(array $repeats): array
    {
        return array_filter(array_column($repeats, 'version', 'number'), fn (string $version): bool => $version !== '');
    }

    /**
     * @param  array<array-key, mixed>  $cards
     * @return array{list<Found>, list<array{line: int|null, name: string, message: string}>}
     */
    private static function all(string $text, array $cards): array
    {
        $written = array_map(self::card(...), array_values($cards), array_keys(array_values($cards)));
        [$pasted, $problems] = trim($text) === '' ? [[], []] : self::read($text);

        return [[...$written, ...array_map(fn (Found $f): Found => $f->with(['number' => $f->number + count($written)]), $pasted)], $problems];
    }

    /** Una del formulario. */
    private static function card(mixed $card, int $n): Found
    {
        $card = is_array($card) ? $card : [];
        $text = fn (mixed $v): string => is_string($v) ? trim($v) : '';
        $wrong = fn (string $message): never => throw ValidationException::withMessages(["cards.$n" => $message]);
        $kind = $card['kind'] ?? null;
        $stem = $text($card['stem'] ?? null);
        in_array($kind, RunLive::KINDS, true) || $wrong('Elige si es de una correcta, de varias o de verdadero o falso.');
        $stem === '' && $wrong('Escribe la pregunta.');
        mb_strlen($stem) > 2000 && $wrong('La pregunta admite hasta 2000 letras.');
        if ($kind === 'tf') {
            $value = $card['value'] ?? null;
            is_bool($value) || $wrong('Marca si es verdadero o falso.');
            $content = ['statements' => [['text' => $stem, 'value' => $value, 'feedback' => '']]];
        } else {
            $options = [];
            foreach (array_slice(array_values(is_array($card['options'] ?? null) ? $card['options'] : []), 0, 10) as $o) {
                $said = $text(is_array($o) ? $o['text'] ?? null : null);
                $right = is_array($o) && ($o['right'] ?? null) === true;
                $said === '' && $right && $wrong('Marcaste como correcta una opción vacía. Escríbela o marca otra.');
                mb_strlen($said) > 500 && $wrong('Una opción admite hasta 500 letras.');
                $said === '' || $options[] = ['text' => $said, 'correct' => $right, 'feedback' => ''];
            }
            count($options) < 2 && $wrong('Escribe al menos dos opciones.');
            $right = count(array_filter(array_column($options, 'correct')));
            $right === 0 && $wrong($kind === 'multi' ? 'Marca cuáles son las correctas.' : 'Marca cuál es la correcta.');
            $kind === 'single' && $right > 1 && $wrong('Marca una sola correcta, o elige «Varias correctas».');
            $content = OptionOrder::content($options);
        }

        return new Found($n + 1, Found::nameOf($stem), data: ['kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $stem, 'hint' => '', 'explanation' => '', 'content' => $content]);
    }

    /** @return array{list<Found>, list<array{line: int|null, name: string, message: string}>} las que se pueden jugar, y las que no */
    private static function read(string $text): array
    {
        try {
            $all = QuestionText::read($text);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['written' => $e->getMessage()]);
        }
        $playable = $others = [];
        foreach ($all as $one) {
            $kind = $one->data['kind'] ?? null;
            if ($kind === null || in_array($kind, RunLive::KINDS, true)) {
                $playable[] = $one;
            } else {
                $others[] = ['line' => $one->line, 'name' => $one->name, 'message' => $kind === 'essay' ? 'Le faltan las opciones. Escríbelas debajo, con un asterisco (*) en la correcta.'
                    : 'Este tipo no se puede jugar en vivo. Aquí entran opción única, varias respuestas y verdadero o falso.'];
            }
        }

        return [$playable, $others];
    }
}
