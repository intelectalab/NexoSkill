<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Contracts\Translation\Translator;
use Illuminate\Contracts\Validation\Factory as Validation;
use Illuminate\Validation\Validator;

/**
 * Qué campos lleva el contenido de un tipo y qué se comprueba en ellos, dicho en español. No es una lista aparte: arma el
 * ejemplo del editor con build(), y anota las reglas con que esa clase valida. Si un tipo cambia un campo, esto cambia solo.
 */
final readonly class KindRules
{
    /** Los ejemplos del editor. Una prueba de la interfaz los mantiene iguales. */
    private const string SAMPLES = 'frontend/src/questions/samples.json';

    /** Lo que acompaña a una pista, o la reemplaza. Lo de otro sitio va con su dirección. */
    private const string MEDIA = 'opcional, objeto con una imagen de «files», un audio o un video: {"image": {"file": "imagen-1"}, "audio": {"url": "https://….mp3"}, "video": {"url": "https://…"}}. Si la pregunta tiene dos lados, uno por lado';

    /** @return array{fields: array<string, string>, rules: list<string>} por el nombre de cada campo, y cada comprobación en una línea */
    public function of(string $kind): array
    {
        /** @var array<string, array{content: array<string, mixed>}> $samples */
        $samples = json_decode((string) file_get_contents(base_path(self::SAMPLES)), true, 64, JSON_THROW_ON_ERROR);
        [$rules, $messages] = self::listened(fn () => KindCatalog::get($kind)->build($samples[$kind]['content'], new Ids(1)));

        $fields = $said = [];
        foreach ($rules as $at => $list) {
            $name = self::name($at);
            // Un archivo se nombra: su identificador y sus medidas los pone el sistema
            if ($name === '' || preg_match('/(?:^|\.)(?:image|audio)\./', $name) === 1) {
                continue;
            }
            if (preg_match('/(?:^|\.)media$/', $name) === 1) {
                $fields[$name] = self::MEDIA;

                continue;
            }
            $fields[$name] = preg_match('/(?:^|\.)(image|audio)$/', $name, $m) === 1
                ? (in_array('required', $list, true) ? 'obligatorio' : 'opcional').', '.($m[1] === 'image' ? 'una imagen de «files»: {"file": "imagen-1"}' : 'un audio de «files»: {"file": "audio-1"}')
                : self::detail($list);
        }
        foreach ($messages as $at => $message) {
            // «stages.*.text.required» habla de «stages.*.text»
            while ($at !== '' && ! isset($rules[$at])) {
                $at = str_contains($at, '.') ? substr($at, 0, (int) strrpos($at, '.')) : '';
            }
            $name = self::name($at);
            if ($name !== '' && preg_match('/(?:^|\.)(?:image|audio)\./', $name) !== 1) {
                $said["$name: $message"] = true;
            }
        }

        return ['fields' => $fields, 'rules' => array_keys($said)];
    }

    /**
     * @param  \Closure(): mixed  $build
     * @return array{array<string, list<string>>, array<string, string>} las reglas y los mensajes de cada validador que usó
     */
    private static function listened(\Closure $build): array
    {
        $rules = $messages = [];
        $usual = app(Validation::class);
        $listening = clone $usual;
        $listening->resolver(function (Translator $translator, array $data, array $given, array $say, array $names) use (&$rules, &$messages): Validator {
            foreach ($given as $at => $list) {
                $rules[(string) $at] = array_values(array_map(fn (mixed $r): string => is_string($r) || $r instanceof \Stringable ? (string) $r : '', is_array($list) ? $list : explode('|', (string) $list)));
            }
            $messages = [...$messages, ...$say];

            return new Validator($translator, $data, $given, $say, $names);
        });
        app()->instance('validator', $listening);
        try {
            $build();
        } finally {
            app()->instance('validator', $usual);
        }

        /** @var array<string, string> $messages */
        return [$rules, $messages];
    }

    /** De «content.stages.*.text» a «stages[].text». */
    private static function name(string $at): string
    {
        return $at === 'content' ? '' : str_replace('.*', '[]', (string) preg_replace('/^content\./', '', $at));
    }

    /** @param list<string> $rules */
    private static function detail(array $rules): string
    {
        $of = [];
        foreach ($rules as $rule) {
            [$name, $value] = [...explode(':', $rule, 2), ''];
            $of[$name] = $value;
        }
        $isList = isset($of['list']);
        $isNumber = isset($of['integer']) || isset($of['numeric']);
        $unit = match (true) {
            $isNumber => '', isset($of['array']) => ' elementos', default => ' letras',
        };
        $field = fn (string $path): string => '«'.self::name($path).'»';
        $parts = [match (true) {
            isset($of['required']) => 'obligatorio',
            isset($of['required_if']) => 'obligatorio si '.$field(explode(',', $of['required_if'], 2)[0]).' es '.str_replace(',', ' o ', explode(',', $of['required_if'], 2)[1] ?? ''),
            isset($of['required_without']) => 'obligatorio si no lleva '.$field($of['required_without']),
            isset($of['required_with']) => 'obligatorio si hay '.$field($of['required_with']),
            default => 'opcional',
        }, match (true) {
            $isList => 'lista', isset($of['array']) => 'objeto', isset($of['integer']) => 'número entero', isset($of['numeric']) => 'número', isset($of['boolean']) => 'true o false', isset($of['string']) => 'texto', default => '',
        }];
        foreach ($of as $name => $value) {
            $parts[] = match ($name) {
                'max' => "hasta $value$unit", 'min' => "desde $value$unit", 'size' => "$value$unit",
                'between' => 'de '.str_replace(',', ' a ', $value).$unit,
                'in' => 'uno de: '.str_replace(['"', ','], ['', ', '], $value),
                'gt' => 'mayor que '.(is_numeric($value) ? $value : $field($value)), 'gte' => 'desde '.(is_numeric($value) ? $value : $field($value)),
                'lt' => 'menor que '.(is_numeric($value) ? $value : $field($value)), 'lte' => 'hasta '.(is_numeric($value) ? $value : $field($value)),
                'multiple_of' => "múltiplo de $value", 'distinct' => 'sin repetir', 'regex' => "con la forma $value",
                default => '',
            };
        }

        return implode(', ', array_filter($parts, fn (string $p): bool => $p !== ''));
    }
}
