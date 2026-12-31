<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Domain\VideoSource;
use Illuminate\Support\Carbon;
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
            'FORUM' => self::forum($data),
            'WALL' => self::wall($data, $before),
            'GLOSSARY' => self::glossary($data),
            'CHOICE' => self::choice($data, $before),
            'SURVEY' => SurveyForm::read($data, $before),
            'VIDEO' => self::video($data, $before),
            // Las preguntas se eligen al abrir la partida
            'GAME' => ['text' => FormRows::text(FormRows::validate($data, self::TEXT, []))],
            default => self::live($data),
        };
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function forum(array $data): array
    {
        $clean = FormRows::validate($data, [
            ...self::TEXT,
            'attach' => ['required', 'boolean'],
            // OPEN: cada quien abre un tema · ONE: una sola conversación · QA: preguntas y respuestas
            'mode' => ['nullable', 'in:OPEN,ONE,QA'],
            'first' => ['boolean'],
            'complete' => ['nullable', 'in:POST,BOTH'],
            // TEACHER: su docente lee lo que escribió cada uno y le pone una nota
            'policy' => ['nullable', 'in:NONE,TEACHER'],
            'weight' => ['nullable', 'decimal:0,2', 'between:0,1000'],
        ], ['weight.*' => 'Un número de 0 a 1000.']);

        return ['text' => FormRows::text($clean), 'attach' => (bool) $clean['attach'], 'mode' => $clean['mode'] ?? 'OPEN',
            'first' => (bool) ($clean['first'] ?? false), 'complete' => $clean['complete'] ?? 'POST', 'policy' => $clean['policy'] ?? 'NONE', 'weight' => isset($clean['weight']) ? (float) $clean['weight'] : null];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function wall(array $data, array $before): array
    {
        $clean = FormRows::validate($data, [
            ...self::TEXT,
            'review' => ['required', 'boolean'],
            'social' => ['boolean'],
            'accepts' => ['nullable', 'in:ALL,PHOTOS,TEXT'],
            // Quién pasa una publicación a otra columna
            'move' => ['nullable', 'in:TEACHER,AUTHOR'],
            'columns' => ['nullable', 'array', 'max:6'],
            'columns.*.id' => ['nullable', 'string'],
            'columns.*.label' => ['required', 'string', 'max:60', 'distinct:ignore_case'],
        ], ['columns.*.label.distinct' => 'Esta columna está repetida.', 'columns.*.label.*' => 'Escribe el nombre de la columna, de hasta 60 letras.', 'columns.*' => 'Hasta 6 columnas.']);
        $columns = array_values($clean['columns'] ?? []);
        $known = FormRows::known(array_merge([], ...array_column($before, 'columns')), 'label', $columns);

        return ['text' => FormRows::text($clean), 'review' => (bool) $clean['review'], 'social' => (bool) ($clean['social'] ?? true), 'accepts' => $clean['accepts'] ?? 'ALL', 'move' => $clean['move'] ?? 'TEACHER',
            'columns' => array_map(function (array $c) use (&$known): array {
                return ['id' => FormRows::id($c, $known, 'label'), 'label' => trim($c['label'])];
            }, $columns)];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function glossary(array $data): array
    {
        $clean = FormRows::validate($data, [
            ...self::TEXT,
            'learners_add' => ['required', 'boolean'],
            'review' => ['required', 'boolean'],
            'categories' => ['nullable', 'array', 'max:12'],
            'categories.*' => ['required', 'string', 'max:60', 'distinct:ignore_case'],
            // Las primeras palabras: entran al glosario al publicar
            'words' => ['nullable', 'array', 'max:300'],
            'words.*.term' => ['required', 'string', 'max:120', 'distinct:ignore_case'],
            'words.*.meaning' => ['required', 'string', 'max:2000'],
            'words.*.category' => ['nullable', 'string', 'max:60'],
        ], ['categories.*.distinct' => 'Esta categoría está repetida.', 'categories.*.*' => 'Escribe el nombre de la categoría, de hasta 60 letras.', 'categories.*' => 'Hasta 12 categorías.', 'words.*.term.distinct' => 'Esta palabra está repetida.', 'words.*.term.*' => 'Escribe la palabra, de hasta 120 letras.', 'words.*.meaning.*' => 'Escribe qué significa, en hasta 2000 letras.', 'words.*' => 'Hasta 300 palabras a la vez.']);

        $categories = array_map(trim(...), array_values($clean['categories'] ?? []));

        return ['text' => FormRows::text($clean), 'learners_add' => (bool) $clean['learners_add'], 'review' => (bool) $clean['review'], 'categories' => $categories,
            // Una categoría que se quitó del formulario no se queda en sus palabras
            'words' => array_map(fn (array $w): array => ['term' => trim($w['term']), 'meaning' => trim($w['meaning']), 'category' => in_array($w['category'] ?? null, $categories, true) ? $w['category'] : null], array_values($clean['words'] ?? []))];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function choice(array $data, array $before): array
    {
        $clean = FormRows::validate($data, [
            'text' => ['required', 'string', 'max:5000'],
            'options' => ['required', 'array', 'between:2,12'],
            'options.*.id' => ['nullable', 'string'],
            'options.*.label' => ['required', 'string', 'max:160', 'distinct:ignore_case'],
            'options.*.capacity' => ['nullable', 'integer', 'between:1,1000'],
            'results' => ['required', 'in:AFTER,CLOSED,NEVER'],
            'change' => ['boolean'],
        ], [
            'text.*' => 'Escribe qué tienen que elegir.',
            'options.*.label.distinct' => 'Esta opción está repetida.',
            'options.*.label.*' => 'Escribe la opción, de hasta 160 letras.',
            'options.*.capacity.*' => 'De 1 a 1000 personas, o vacío para no poner límite.',
            'options.*' => 'Pon de 2 a 12 opciones.',
        ]);
        $known = FormRows::known(array_merge([], ...array_column($before, 'options')), 'label', $clean['options']);

        return ['text' => FormRows::text($clean), 'results' => $clean['results'], 'change' => (bool) ($clean['change'] ?? true), 'options' => array_map(function (array $o) use (&$known): array {
            return [
                'id' => FormRows::id($o, $known, 'label'), 'label' => trim($o['label']), 'capacity' => isset($o['capacity']) ? (int) $o['capacity'] : null,
            ];
        }, array_values($clean['options']))];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<array<string, mixed>>  $before
     * @return array<string, mixed>
     */
    private static function video(array $data, array $before): array
    {
        $clean = FormRows::validate($data, [
            ...self::TEXT,
            // Un enlace o un archivo propio
            'url' => ['nullable', 'required_without:file_id', 'string', 'max:2000'],
            'file_id' => ['nullable', 'uuid'],
            'no_skip' => ['required', 'boolean'],
            // Cuánto hay que ver, en porcentaje. Vacío: hasta el final
            'min' => ['nullable', 'integer', 'between:10,100'],
            'captions' => ['nullable', 'string', 'max:300000', 'starts_with:WEBVTT'],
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
            'url.*' => 'Pega el enlace del video o sube el archivo.',
            'file_id.*' => 'Ese archivo ya no sirve. Súbelo de nuevo.',
            'min.*' => 'De 10 a 100 por ciento.',
            'captions.*' => 'Sube los subtítulos en un archivo .vtt o .srt, de hasta 300 KB.',
            'pauses.*.at.distinct' => 'Ya hay otra pausa en ese momento.',
            'pauses.*.at.*' => 'Escribe el momento como minuto:segundo, por ejemplo 1:30.',
            'pauses.*.question_id.distinct' => 'Esta pregunta ya está en otra pausa.',
            'pauses.*.question_id.*' => 'Elige la pregunta.',
            'pauses.*.text.*' => 'Escribe el texto, de hasta 2000 letras.',
            'pauses.*.rewind.*' => 'Escribe el momento como minuto:segundo, por ejemplo 0:45.',
            'pauses.*' => 'Un video lleva hasta 50 pausas.',
        ]);
        $own = $clean['file_id'] ?? null;
        try {
            $source = $own === null ? VideoSource::read($clean['url'])->toArray() : ['provider' => 'FILE', 'ref' => $own, 'library' => null, 'hash' => null];
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['shared.url' => $e->getMessage()]);
        }
        $known = FormRows::known(array_merge([], ...array_column($before, 'pauses')), 'id', $clean['pauses']);
        $pauses = [];
        foreach (array_values($clean['pauses']) as $n => $p) {
            $question = $p['kind'] === 'QUESTION';
            $rewind = $question && isset($p['rewind']) ? (int) $p['rewind'] : null;
            if ($rewind !== null && $rewind >= (int) $p['at']) {
                throw ValidationException::withMessages(["shared.pauses.$n.rewind" => 'Tiene que ser antes de la pregunta.']);
            }
            $pauses[] = ['id' => FormRows::id($p, $known, 'id'), 'at' => (int) $p['at'], 'kind' => $p['kind'], 'question_id' => $question ? $p['question_id'] : null,
                'text' => $question ? '' : trim((string) $p['text']), 'required' => $question && $p['required'], 'rewind' => $rewind];
        }
        usort($pauses, fn (array $a, array $b): int => $a['at'] <=> $b['at']);

        return ['text' => FormRows::text($clean), 'url' => $own === null ? trim($clean['url']) : '', 'file_id' => $own, 'source' => $source, 'no_skip' => (bool) $clean['no_skip'], 'min' => isset($clean['min']) ? (int) $clean['min'] : null,
            // Los de YouTube, Vimeo y Bunny se ponen en su sitio
            'captions' => $source['provider'] === 'FILE' ? ($clean['captions'] ?? null) : null,
            'duration' => isset($clean['duration']) ? (int) $clean['duration'] : null, 'pauses' => $pauses];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function live(array $data): array
    {
        $link = ['string', 'max:1000', 'url:https', 'not_regex:/\s/'];
        $clean = FormRows::validate($data, [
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

        return ['text' => FormRows::text($clean), 'class' => [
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
}
