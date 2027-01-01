<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\LiveGames\Application\Contracts\GameSetup;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Modules\Questions\Application\Contracts\LiveWriting;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class GameSettings implements GameSetup
{
    public const string SCHEDULED = 'SCHEDULED';

    public function __construct(private TenantContext $context, private CurrentPerson $person, private LiveBank $bank, private LiveWriting $writing, private QuestionCatalog $questions) {}

    /** @param array<string, mixed> $settings las de una partida de antes no lo dicen: es en clase */
    public static function isScheduled(array $settings): bool
    {
        return ($settings['mode'] ?? null) === self::SCHEDULED;
    }

    public function read(string $courseId, array $data, array $before): array
    {
        $clean = self::validated($data);
        $text = trim((string) ($clean['text'] ?? ''));
        if (! self::isScheduled($clean)) {
            // Las preguntas se eligen al abrir la partida
            return ['text' => $text, 'mode' => 'CLASS'];
        }
        $add = [...['quizzes' => [], 'topics' => [], 'count' => 10, 'written' => '', 'cards' => []], ...array_filter((array) ($clean['add'] ?? []), fn (mixed $v): bool => $v !== null)];
        /** @var list<string> $all */
        $all = [...$this->kept($courseId, (array) ($clean['questions'] ?? []), $before), ...$this->written($courseId, (string) $add['written'], (array) $add['cards'])];
        if ($add['quizzes'] !== [] || $add['topics'] !== []) {
            $all = [...$all, ...$this->bank->questionsOf($this->bank->deal($courseId, array_values($add['quizzes']), array_values($add['topics']), (int) $add['count'])['versions'])];
        }
        $all = array_slice(array_values(array_unique($all)), 0, Games::QUESTIONS_MAX);
        if ($all === []) {
            throw ValidationException::withMessages(['shared.questions' => 'Elige de dónde salen las preguntas o escríbelas.']);
        }
        // Así viajan con el curso las que son del banco general
        $this->questions->bring($courseId, $all);

        return ['text' => $text, 'mode' => self::SCHEDULED, 'seconds' => (int) $clean['seconds'], 'questions' => $all];
    }

    public function shown(string $courseId, array $settings): array
    {
        if (! self::isScheduled($settings)) {
            return [];
        }
        $found = $this->bank->chosen($courseId, $settings['questions']);

        return ['questions' => array_map(fn (string $id, array $q): array => ['id' => $id, 'kind' => $q['kind'], 'stem' => $q['stem']], array_keys($found), $found)];
    }

    public function publish(string $courseId, string $itemId, array $settings): array
    {
        // Con quien ya la jugó se decide: todos juegan lo mismo, aunque entre tanto se haya ocultado
        $run = $this->context->elevate(fn (): ?stdClass => DB::table('game_runs')->where('activity_id', $itemId)->first(['id', 'seconds']));
        $stay = 'ya la jugaron, así que sus preguntas, su tiempo y su forma de jugarse no se cambian. Déjala como estaba, u ocúltala y crea otra.';
        if (! self::isScheduled($settings)) {
            return ['settings' => ['text' => $settings['text'] ?? '', 'mode' => 'CLASS'], 'problem' => $run === null ? null : $stay];
        }
        $ids = array_column($settings['questions'], 'id');
        if ($run !== null) {
            /** @var list<string> $versions */
            $versions = $this->context->elevate(fn (): array => DB::table('game_run_questions')->where('run_id', $run->id)->orderBy('position')->pluck('question_version_id')->all());
            $old = $this->bank->questionsOf($versions);

            return ['settings' => [...$settings, 'questions' => array_map(fn (string $id, string $version): array => ['id' => $id, 'version' => $version], $old, $versions)],
                'problem' => (int) $run->seconds === (int) $settings['seconds'] && array_diff($ids, $old) === [] && array_diff($old, $ids) === [] ? null : $stay];
        }
        $found = $this->bank->chosen($courseId, $ids);
        $this->bank->freeze(array_column($found, 'version'));

        return ['settings' => [...$settings, 'questions' => array_map(fn (string $id, array $q): array => ['id' => $id, 'version' => $q['version']], array_keys($found), $found)],
            'problem' => $found === [] ? 'sus preguntas ya no están en el banco. Elige otras.' : null];
    }

    /**
     * Las que ya tenía. Una que se suma por aquí es de la copia de otro curso: vale si esta persona la puede usar.
     *
     * @param  array<array-key, mixed>  $sent
     * @param  array<string, mixed>  $before
     * @return list<string>
     */
    private function kept(string $courseId, array $sent, array $before): array
    {
        $ids = array_values(array_unique(array_map(fn (mixed $q): string => (string) (is_array($q) ? $q['id'] ?? '' : $q), $sent)));
        $new = array_values(array_diff($ids, $before['questions'] ?? []));
        $may = $new === [] ? [] : $this->bank->chosen($courseId, $new, mine: true);

        return array_values(array_filter(array_keys($this->bank->chosen($courseId, $ids)), fn (string $id): bool => ! in_array($id, $new, true) || isset($may[$id])));
    }

    /**
     * @param  array<array-key, mixed>  $cards
     * @return list<string> quedan como borrador en el banco del curso
     */
    private function written(string $courseId, string $text, array $cards): array
    {
        if (trim($text) === '' && $cards === []) {
            return [];
        }
        if (! $this->person->may('bank.edit')) {
            throw ValidationException::withMessages(['shared.add.written' => 'Tu rol no puede escribir preguntas en el banco. Elige un cuestionario o una categoría.']);
        }
        try {
            $versions = $this->writing->keep($courseId, $text, $cards);
        } catch (ValidationException $e) {
            throw self::placed($e->errors(), 'shared.add.');
        }
        if ($versions === []) {
            throw ValidationException::withMessages(['shared.add.written' => 'Ninguna de las preguntas que escribiste se puede jugar. Revisa lo que falta.']);
        }

        return $this->bank->questionsOf($versions);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function validated(array $data): array
    {
        $validator = validator($data, [
            'text' => ['nullable', 'string', 'max:5000'],
            'mode' => ['nullable', 'in:CLASS,SCHEDULED'],
            'seconds' => ['required_if:mode,SCHEDULED', 'nullable', 'integer', Rule::in(Games::SECONDS)],
            'questions' => ['nullable', 'array', 'max:'.Games::QUESTIONS_MAX],
            'questions.*' => [fn (string $field, mixed $v, callable $fail) => Str::isUuid(is_array($v) ? $v['id'] ?? null : $v) ? null : $fail('Elige la pregunta otra vez.')],
            'add' => ['nullable', 'array'],
            'add.quizzes' => ['nullable', 'array', 'max:20'], 'add.quizzes.*' => ['uuid', 'distinct'],
            'add.topics' => ['nullable', 'array', 'max:20'], 'add.topics.*' => ['uuid', 'distinct'],
            'add.count' => ['nullable', 'integer', 'between:1,'.Games::QUESTIONS_MAX],
            'add.written' => ['nullable', 'string', 'max:60000'],
            'add.cards' => ['nullable', 'array', 'max:'.Games::QUESTIONS_MAX],
        ], [
            'text.max' => 'Hasta 5000 letras.',
            'mode.*' => 'Elige si se juega en clase o queda programada.',
            'seconds.*' => 'Elige cuánto dura cada pregunta.',
            'questions.max' => 'Van de 1 a '.Games::QUESTIONS_MAX.' preguntas.',
            'add.quizzes.*' => 'Elige hasta 20 cuestionarios de la lista.',
            'add.topics.*' => 'Elige hasta 20 categorías de la lista.',
            'add.count.*' => 'Van de 1 a '.Games::QUESTIONS_MAX.' preguntas.',
            'add.written.*' => 'Es demasiado texto junto. Deja hasta '.Games::QUESTIONS_MAX.' preguntas.',
            'add.cards.*' => 'Van de 1 a '.Games::QUESTIONS_MAX.' preguntas.',
        ]);
        if ($validator->fails()) {
            throw self::placed($validator->errors()->messages(), 'shared.');
        }

        /** @var array<string, mixed> */
        return $validator->validated();
    }

    /** @param array<string, array<string>> $errors */
    private static function placed(array $errors, string $prefix): ValidationException
    {
        return ValidationException::withMessages(collect($errors)->mapWithKeys(fn (array $m, string $field): array => ["$prefix$field" => $m])->all());
    }
}
