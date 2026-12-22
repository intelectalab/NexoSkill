<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Domain\VideoSource;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/** Lo que escribe el docente en cada formulario, revisado y con su forma definitiva. */
final readonly class SettingsForm
{
    private const array TEXT = ['text' => ['nullable', 'string', 'max:5000']];

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before  lo guardado y lo publicado: las opciones y preguntas que siguen conservan su id, también si se quitan y se vuelven a escribir
     * @return array<string, mixed>
     */
    public function read(string $type, array $data, array $before): array
    {
        return match ($type) {
            'FORUM' => self::simple($data, ['attach']),
            'WALL' => self::simple($data, ['review']),
            'GLOSSARY' => self::simple($data, ['learners_add', 'review']),
            'CHOICE' => self::choice($data, $before),
            'SURVEY' => self::survey($data, $before),
            'VIDEO' => self::video($data, $before),
            default => self::live($data),
        };
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<string>  $flags
     * @return array<string, mixed>
     */
    private static function simple(array $data, array $flags): array
    {
        $clean = self::validate($data, [...self::TEXT, ...array_fill_keys($flags, ['required', 'boolean'])], []);

        return ['text' => self::text($clean), ...array_map(fn (string $f): bool => (bool) $clean[$f], array_combine($flags, $flags))];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function choice(array $data, array $before): array
    {
        $clean = self::validate($data, [
            'text' => ['required', 'string', 'max:5000'],
            'options' => ['required', 'array', 'between:2,12'],
            'options.*.id' => ['nullable', 'string'],
            'options.*.label' => ['required', 'string', 'max:160', 'distinct:ignore_case'],
            'options.*.capacity' => ['nullable', 'integer', 'between:1,1000'],
            'results' => ['required', 'in:AFTER,NEVER'],
        ], [
            'text.*' => 'Escribe qué tienen que elegir.',
            'options.*.label.distinct' => 'Esta opción está repetida.',
            'options.*.label.*' => 'Escribe la opción, de hasta 160 letras.',
            'options.*.capacity.*' => 'De 1 a 1000 personas, o vacío para no poner límite.',
            'options.*' => 'Pon de 2 a 12 opciones.',
        ]);
        $known = self::known(array_merge([], ...array_column($before, 'options')), 'label', $clean['options']);

        return ['text' => self::text($clean), 'results' => $clean['results'], 'options' => array_map(function (array $o) use (&$known): array {
            return [
                'id' => self::id($o, $known, 'label'), 'label' => trim($o['label']), 'capacity' => isset($o['capacity']) ? (int) $o['capacity'] : null,
            ];
        }, array_values($clean['options']))];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function survey(array $data, array $before): array
    {
        $clean = self::validate($data, [
            ...self::TEXT,
            'anonymous' => ['required', 'boolean'],
            'questions' => ['required', 'array', 'between:1,30'],
            'questions.*.id' => ['nullable', 'string'],
            'questions.*.kind' => ['required', 'in:ONE,MANY,SCALE,TEXT'],
            'questions.*.text' => ['required', 'string', 'max:500'],
            'questions.*.required' => ['required', 'boolean'],
            'questions.*.options' => ['nullable', 'array', 'max:10'],
            'questions.*.options.*.id' => ['nullable', 'string'],
            'questions.*.options.*.text' => ['required_if:questions.*.kind,ONE,MANY', 'nullable', 'string', 'max:160'],
        ], [
            'questions.*.text.*' => 'Escribe la pregunta, de hasta 500 letras.',
            'questions.*.options.*.text.*' => 'Escribe la opción, de hasta 160 letras.',
            'questions.*.options.*' => 'Hasta 10 opciones.',
            'questions.*' => 'Pon de 1 a 30 preguntas.',
        ]);
        $old = array_merge([], ...array_column($before, 'questions'));
        $known = self::known($old, 'text', $clean['questions']);
        $questions = [];
        foreach (array_values($clean['questions']) as $n => $q) {
            $options = in_array($q['kind'], ['ONE', 'MANY'], true) ? array_values($q['options'] ?? []) : [];
            if ($options !== [] || in_array($q['kind'], ['ONE', 'MANY'], true)) {
                $texts = array_map(fn (array $o): string => mb_strtolower(trim((string) $o['text'])), $options);
                if (count($texts) < 2 || count(array_unique($texts)) !== count($texts)) {
                    throw ValidationException::withMessages(["shared.questions.$n.options" => 'Pon al menos 2 opciones distintas.']);
                }
            }
            $id = self::id($q, $known, 'text');
            $knownOptions = self::known(array_merge([], ...array_column(array_filter($old, fn (array $o): bool => $o['id'] === $id), 'options')), 'text', $options);
            $questions[] = ['id' => $id, 'kind' => $q['kind'], 'text' => trim($q['text']), 'required' => (bool) $q['required'],
                'options' => array_map(function (array $o) use (&$knownOptions): array {
                    return ['id' => self::id($o, $knownOptions, 'text'), 'text' => trim((string) $o['text'])];
                }, $options)];
        }

        return ['text' => self::text($clean), 'anonymous' => (bool) $clean['anonymous'], 'questions' => $questions];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function video(array $data, array $before): array
    {
        $clean = self::validate($data, [
            ...self::TEXT,
            'url' => ['required', 'string', 'max:2000'],
            'no_skip' => ['required', 'boolean'],
            'duration' => ['nullable', 'integer', 'between:1,86400'],
            'pauses' => ['present', 'array', 'max:50'],
            'pauses.*.id' => ['nullable', 'string'],
            'pauses.*.at' => ['required', 'integer', 'between:0,86400', 'distinct'],
            'pauses.*.kind' => ['required', 'in:QUESTION,NOTE'],
            'pauses.*.question_id' => ['required_if:pauses.*.kind,QUESTION', 'nullable', 'uuid', 'distinct'],
            'pauses.*.text' => ['required_if:pauses.*.kind,NOTE', 'nullable', 'string', 'max:2000'],
            'pauses.*.required' => ['required', 'boolean'],
            'pauses.*.rewind' => ['nullable', 'integer', 'min:0'],
        ], [
            'url.*' => 'Pega el enlace del video.',
            'pauses.*.at.distinct' => 'Ya hay otra pausa en ese momento.',
            'pauses.*.at.*' => 'Escribe el momento como minuto:segundo, por ejemplo 1:30.',
            'pauses.*.question_id.distinct' => 'Esta pregunta ya está en otra pausa.',
            'pauses.*.question_id.*' => 'Elige la pregunta.',
            'pauses.*.text.*' => 'Escribe el texto, de hasta 2000 letras.',
            'pauses.*.rewind.*' => 'Escribe el momento como minuto:segundo, por ejemplo 0:45.',
            'pauses.*' => 'Un video lleva hasta 50 pausas.',
        ]);
        try {
            $source = VideoSource::read($clean['url']);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['shared.url' => $e->getMessage()]);
        }
        $known = self::known(array_merge([], ...array_column($before, 'pauses')), 'id', $clean['pauses']);
        $pauses = [];
        foreach (array_values($clean['pauses']) as $n => $p) {
            $question = $p['kind'] === 'QUESTION';
            $rewind = $question && isset($p['rewind']) ? (int) $p['rewind'] : null;
            if ($rewind !== null && $rewind >= (int) $p['at']) {
                throw ValidationException::withMessages(["shared.pauses.$n.rewind" => 'Tiene que ser antes de la pregunta.']);
            }
            $pauses[] = ['id' => self::id($p, $known, 'id'), 'at' => (int) $p['at'], 'kind' => $p['kind'], 'question_id' => $question ? $p['question_id'] : null,
                'text' => $question ? '' : trim((string) $p['text']), 'required' => $question && $p['required'], 'rewind' => $rewind];
        }
        usort($pauses, fn (array $a, array $b): int => $a['at'] <=> $b['at']);

        return ['text' => self::text($clean), 'url' => trim($clean['url']), 'source' => $source->toArray(), 'no_skip' => (bool) $clean['no_skip'],
            'duration' => isset($clean['duration']) ? (int) $clean['duration'] : null, 'pauses' => $pauses];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function live(array $data): array
    {
        $link = ['string', 'max:1000', 'url:https', 'not_regex:/\s/'];
        $clean = self::validate($data, [
            ...self::TEXT,
            'url' => ['required', ...$link],
            'starts_at' => ['required', 'date'],
            'minutes' => ['required', 'integer', 'between:5,600'],
            'recording_url' => ['nullable', ...$link],
            'cancelled' => ['required', 'boolean'],
        ], [
            'url.*' => 'Pega el enlace de la reunión. Tiene que empezar con https://',
            'recording_url.*' => 'Pega el enlace de la grabación. Tiene que empezar con https://',
            'starts_at.*' => 'Elige el día y la hora.',
            'minutes.*' => 'De 5 a 600 minutos.',
        ]);
        $host = strtolower((string) parse_url($clean['url'], PHP_URL_HOST));

        return ['text' => self::text($clean), 'class' => [
            'join_url' => $clean['url'], 'recording_url' => $clean['recording_url'] ?? null, 'starts_at' => Carbon::parse($clean['starts_at']), 'duration_minutes' => (int) $clean['minutes'],
            'status' => $clean['cancelled'] ? 'CANCELLED' : 'SCHEDULED',
            'provider' => match (true) {
                preg_match('/(^|\.)zoom\.us$/', $host) === 1 => 'ZOOM',
                $host === 'meet.google.com' => 'MEET',
                preg_match('/(^|\.)teams\.(microsoft|live)\.com$/', $host) === 1 => 'TEAMS',
                default => 'OTHER',
            },
        ]];
    }

    /** @param array<string, mixed> $clean */
    private static function text(array $clean): string
    {
        return trim((string) ($clean['text'] ?? ''));
    }

    /**
     * @param  array<array-key, array<string, mixed>>  $rows
     * @param  array<array-key, array<string, mixed>>  $sent  las que llegan con su id: a esas no se les quita por el texto
     * @return array<string, string|null> texto por id
     */
    private static function known(array $rows, string $text, array $sent): array
    {
        $texts = array_map(fn (mixed $t): string => mb_strtolower((string) $t), array_column($rows, $text, 'id'));

        return array_replace($texts, array_fill_keys(array_intersect(array_keys($texts), array_column($sent, 'id')), null));
    }

    /**
     * El que ya tenía, o el de una fila guardada con el mismo texto. Cada uno se usa una vez.
     *
     * @param  array<string, mixed>  $row
     * @param  array<string, string|null>  $known
     */
    private static function id(array $row, array &$known, string $text): string
    {
        $id = $row['id'] ?? null;
        if (! is_string($id) || ! array_key_exists($id, $known)) {
            $id = array_search(mb_strtolower(trim((string) ($row[$text] ?? ''))), $known, true);
        }
        if ($id === false) {
            return (string) Str::uuid();
        }
        unset($known[$id]);

        return $id;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $rules
     * @param  array<string, string>  $messages
     * @return array<string, mixed>
     */
    private static function validate(array $data, array $rules, array $messages): array
    {
        $validator = validator($data, $rules, [...$messages, 'text.max' => 'Hasta 5000 letras.']);
        if ($validator->fails()) {
            // El formulario del curso los muestra junto a los demás
            throw ValidationException::withMessages(collect($validator->errors()->messages())->mapWithKeys(fn (array $m, string $field): array => ["shared.$field" => $m])->all());
        }

        /** @var array<string, mixed> */
        return self::inOrder($validator->validated());
    }

    /**
     * Laravel arma lo validado regla por regla: una fila sin id quedaría después de las que sí lo traen.
     *
     * @param  array<array-key, mixed>  $data
     * @return array<array-key, mixed>
     */
    private static function inOrder(array $data): array
    {
        if (array_filter(array_keys($data), is_string(...)) === []) {
            ksort($data);
        }

        return array_map(fn (mixed $v): mixed => is_array($v) ? self::inOrder($v) : $v, $data);
    }
}
