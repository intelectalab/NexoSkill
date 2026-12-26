<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Domain\SurveyFlow;
use Illuminate\Validation\ValidationException;

/** Una encuesta como la arma el docente. */
final class SurveyForm
{
    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    public static function read(array $data, array $before): array
    {
        $clean = FormRows::validate($data, [
            'text' => ['nullable', 'string', 'max:5000'],
            'anonymous' => ['required', 'boolean'],
            'change' => ['boolean'],
            'results' => ['nullable', 'in:NEVER,ANSWERED,CLOSED'],
            'questions' => ['required', 'array', 'between:1,60'],
            'questions.*.id' => ['nullable', 'string', 'max:40'],
            'questions.*.kind' => ['required', 'in:'.implode(',', SurveyFlow::KINDS)],
            'questions.*.text' => ['required', 'string', 'max:2000'],
            'questions.*.required' => ['required', 'boolean'],
            'questions.*.hidden' => ['boolean'],
            'questions.*.page' => ['boolean'],
            'questions.*.options' => ['nullable', 'array', 'max:10'],
            'questions.*.options.*.id' => ['nullable', 'string', 'max:40'],
            'questions.*.options.*.text' => ['nullable', 'string', 'max:160'],
            'questions.*.rows' => ['nullable', 'array', 'max:12'],
            'questions.*.rows.*.id' => ['nullable', 'string', 'max:40'],
            'questions.*.rows.*.text' => ['nullable', 'string', 'max:300'],
            'questions.*.if' => ['nullable', 'array:question,op,value'],
            'questions.*.if.question' => ['required_with:questions.*.if', 'string'],
            'questions.*.if.op' => ['required_with:questions.*.if', 'in:IS,MIN,MAX'],
            'questions.*.if.value' => ['required_with:questions.*.if'],
        ], [
            'questions.*.text.*' => 'Escribe la pregunta, de hasta 2000 letras.',
            'questions.*.options.*.text.*' => 'Escribe la opción, de hasta 160 letras.',
            'questions.*.rows.*.text.*' => 'Escribe la afirmación, de hasta 300 letras.',
            'questions.*.options.*' => 'Hasta 10 opciones.',
            'questions.*.rows.*' => 'Hasta 12 afirmaciones.',
            'questions.*.if.*' => 'Elige la pregunta y la respuesta de la que depende.',
            'questions.*' => 'Pon de 1 a 60 preguntas.',
        ]);

        $old = array_merge([], ...array_column($before, 'questions'));
        $known = FormRows::known($old, 'text', $clean['questions']);
        /** @var array<array-key, array{at: int, question: array<string, mixed>, options: array<array-key, string>}> $seen lo que ya pasó, por el nombre con que llegó */
        $seen = [];
        $questions = [];
        foreach (array_values($clean['questions']) as $n => $q) {
            $id = FormRows::id($q, $known, 'text');
            $of = array_filter($old, fn (array $o): bool => $o['id'] === $id);
            $named = [];
            $options = in_array($q['kind'], SurveyFlow::WITH_OPTIONS, true) ? self::list($q['options'] ?? [], array_column($of, 'options'), "questions.$n.options", 'opciones distintas', 2, $named) : [];
            $none = [];
            $rows = $q['kind'] === 'TABLE' ? self::list($q['rows'] ?? [], array_column($of, 'rows'), "questions.$n.rows", 'afirmaciones distintas', 1, $none) : [];
            $question = ['id' => $id, 'kind' => $q['kind'], 'text' => trim($q['text']), 'required' => (bool) $q['required'], 'options' => $options, 'rows' => $rows,
                'hidden' => (bool) ($q['hidden'] ?? false), 'page' => $n > 0 && ($q['page'] ?? false), 'if' => isset($q['if']) ? self::condition($q['if'], $seen, "questions.$n.if") : null];
            $questions[] = $question;
            $seen[$q['id'] ?? $id] = $seen[$id] = ['at' => $n, 'question' => $question, 'options' => $named];
        }
        $anonymous = (bool) $clean['anonymous'];

        return ['text' => FormRows::text($clean), 'anonymous' => $anonymous,
            // De una anónima no se sabe cuál es la suya, así que no hay qué cambiar
            'change' => ! $anonymous && ($clean['change'] ?? false), 'results' => $clean['results'] ?? 'NEVER', 'questions' => $questions];
    }

    /**
     * @param  array<array-key, array<string, mixed>>  $sent
     * @param  list<list<array<string, mixed>>>  $old
     * @param  array<array-key, string>  $named  el identificador final de cada nombre que llegó
     * @return list<array{id: string, text: string}>
     */
    private static function list(array $sent, array $old, string $field, string $what, int $min, array &$named): array
    {
        $sent = array_values(array_filter($sent, fn (array $o): bool => trim((string) ($o['text'] ?? '')) !== ''));
        $texts = array_map(fn (array $o): string => mb_strtolower(trim((string) $o['text'])), $sent);
        if (count($texts) < $min || count(array_unique($texts)) !== count($texts)) {
            throw ValidationException::withMessages(["shared.$field" => $min === 1 ? 'Pon al menos una afirmación, sin repetirlas.' : "Pon al menos $min $what."]);
        }
        $known = FormRows::known(array_merge([], ...$old), 'text', $sent);
        $list = [];
        foreach ($sent as $o) {
            $id = FormRows::id($o, $known, 'text');
            $named[$o['id'] ?? $id] = $named[$id] = $id;
            $list[] = ['id' => $id, 'text' => trim((string) $o['text'])];
        }

        return $list;
    }

    /**
     * @param  array<string, mixed>  $if
     * @param  array<array-key, array{at: int, question: array<string, mixed>, options: array<array-key, string>}>  $seen
     * @return array{question: string, op: string, value: string|int}
     */
    private static function condition(array $if, array $seen, string $field): array
    {
        $on = $seen[(string) $if['question']] ?? null;
        $kind = $on['question']['kind'] ?? '';
        $range = SurveyFlow::NUMBERS[$kind] ?? null;
        $value = match (true) {
            $range !== null => is_numeric($if['value']) && $if['op'] !== 'IS' && $if['value'] >= $range[0] && $if['value'] <= $range[1] ? (int) $if['value'] : null,
            $if['op'] !== 'IS' => null,
            $kind === 'YESNO' => in_array($if['value'], ['YES', 'NO'], true) ? $if['value'] : null,
            in_array($kind, ['ONE', 'MANY'], true) => $on['options'][(string) $if['value']] ?? null,
            default => null,
        };
        if ($on === null || $value === null) {
            throw ValidationException::withMessages(["shared.$field" => 'Solo puede depender de una pregunta anterior: elige cuál y con qué respuesta.']);
        }

        return ['question' => $on['question']['id'], 'op' => $if['op'], 'value' => $value];
    }
}
