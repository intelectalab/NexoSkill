<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Lámina interactiva: el docente la arma con dibujos, textos y fotos. Cada cosa adorna, se toca, se arrastra
 * o recibe. El alumno sabe cuáles puede tocar o mover, nunca cuáles son las correctas.
 *
 * «x» e «y» son el centro, de 0 a 100. El tamaño es el ancho en partes del ancho de la lámina; en un texto,
 * el de su letra. Los dibujos y fondos se guardan por su nombre: los tiene la página.
 */
final class Board implements Kind
{
    use Common, Pictures;

    private const string NAME = 'regex:/^[a-z][a-z-]{1,29}$/D';

    /** Más chico no se acierta con el dedo en un teléfono. */
    private const array EASY_TO_TOUCH = ['drawing' => 12, 'image' => 12, 'text' => 6];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'background' => ['required', 'string', self::NAME],
            ...self::pictureRules('image'),
            'elements' => ['required', 'array', 'list', 'min:1', 'max:40'],
            'elements.*.key' => ['required', 'string', 'max:40', 'distinct'],
            'elements.*.type' => ['required', 'in:drawing,text,image'],
            'elements.*.role' => ['required', 'in:decor,correct,wrong,move,target'],
            'elements.*.drawing' => ['required_if:content.elements.*.type,drawing', 'nullable', 'string', self::NAME],
            'elements.*.text' => ['required_if:content.elements.*.type,text', 'nullable', 'string', 'max:60'],
            'elements.*.color' => ['nullable', 'string', self::NAME],
            'elements.*.plate' => ['nullable', 'boolean'],
            ...self::pictureRules('elements.*.image'),
            'elements.*.x' => ['required', 'numeric', 'between:0,100'],
            'elements.*.y' => ['required', 'numeric', 'between:0,100'],
            'elements.*.size' => ['required', 'numeric', 'between:3,100'],
            'elements.*.turn' => ['nullable', 'numeric', 'between:-180,180'],
            'elements.*.to' => ['nullable', 'string', 'max:40'],
        ], [
            'background.*' => 'Elige un fondo.',
            'elements.*' => 'Agrega de 1 a 40 cosas a la lámina.',
            'elements.*.text.*' => 'Escribe este texto, de hasta 60 letras.',
            'elements.*.*.*' => 'Quita esto y vuelve a agregarlo.',
        ]);

        $id = [];
        foreach ($clean['elements'] as $row) {
            $id[$row['key']] = $ids->next();
        }

        $elements = $items = $targets = $correct = $places = [];
        foreach ($clean['elements'] as $i => $row) {
            $elements[] = ['id' => $id[$row['key']], ...self::look($row, $i),
                'x' => round((float) $row['x'], 1), 'y' => round((float) $row['y'], 1), 'size' => round((float) $row['size'], 1), 'turn' => round((float) ($row['turn'] ?? 0))];
            if ($row['role'] === 'decor') {
                continue;
            }
            if ($row['size'] < self::EASY_TO_TOUCH[$row['type']]) {
                self::fail("elements.$i.size", 'Hazlo más grande: en un teléfono no se podría tocar.');
            }
            if ($row['role'] === 'target') {
                $targets[] = $id[$row['key']];
            } else {
                $items[] = $id[$row['key']];
            }
            if ($row['role'] === 'correct') {
                $correct[] = $id[$row['key']];
            }
            if ($row['role'] === 'move') {
                $places[$id[$row['key']]] = [$i, $row['to'] ?? null];
            }
        }

        foreach ($places as $item => [$i, $to]) {
            $target = count($targets) === 1 ? $targets[0] : ($id[$to ?? ''] ?? null);
            if (! in_array($target, $targets, true)) {
                self::fail($targets === [] ? 'elements' : "elements.$i.to", $targets === [] ? 'Falta marcar dónde se dejan las cosas.' : 'Elige a dónde va.');
            }
            $places[$item] = $target;
        }
        self::playable($items, $targets, $correct, $places);

        // Ordenados por su identificador, que es al azar: la lista no dice nada
        sort($items);
        sort($targets);

        return new Built(
            ['background' => $clean['background'], 'image' => self::picture($clean['image'] ?? null), 'elements' => $elements,
                'items' => $items, 'targets' => $targets, 'many' => count($correct) > 1],
            $targets === [] ? ['correct' => $correct] : ['places' => $places],
        );
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $role = fn (string $id): string => match (true) {
            in_array($id, $prompt['targets'], true) => 'target',
            isset($secret['places'][$id]) => 'move',
            in_array($id, $secret['correct'] ?? [], true) => 'correct',
            in_array($id, $prompt['items'], true) => 'wrong',
            default => 'decor',
        };

        // Las claves solo sirven dentro del formulario, para decir a dónde va cada cosa
        $keys = [];
        foreach ($prompt['elements'] as $i => $e) {
            $keys[$e['id']] = "e$i";
        }

        return ['background' => $prompt['background'], 'image' => $prompt['image'], 'elements' => array_map(
            fn (array $e): array => ['key' => $keys[$e['id']], ...array_diff_key($e, ['id' => true]), 'role' => $role($e['id']), 'to' => $keys[$secret['places'][$e['id']] ?? ''] ?? null],
            $prompt['elements'],
        )];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [
            'background' => $prompt['background'], 'image' => $prompt['image'],
            'elements' => array_map(fn (array $e): array => array_intersect_key($e, array_flip(['id', 'type', 'drawing', 'text', 'color', 'plate', 'image', 'x', 'y', 'size', 'turn'])), $prompt['elements']),
            'items' => $prompt['items'], 'targets' => $prompt['targets'], 'many' => $prompt['many'],
        ];
    }

    public function read(array $prompt, array $response): ?array
    {
        if ($prompt['targets'] === []) {
            $selected = $response['selected'] ?? [];
            if ($selected === []) {
                return null;
            }
            if (! is_array($selected) || array_filter($selected, fn (mixed $id): bool => ! in_array($id, $prompt['items'], true)) !== []
                || (! $prompt['many'] && count($selected) > 1)) {
                throw InvalidResponse::foreign();
            }

            return ['selected' => array_values(array_unique($selected))];
        }

        $places = $response['places'] ?? [];
        if ($places === []) {
            return null;
        }
        if (! is_array($places)) {
            throw InvalidResponse::foreign();
        }
        foreach ($places as $item => $target) {
            if (! in_array($item, $prompt['items'], true) || ! in_array($target, $prompt['targets'], true)) {
                throw InvalidResponse::foreign();
            }
        }

        return ['places' => $places];
    }

    /**
     * Cada cosa de más descuenta un acierto. Dos iguales valen lo mismo: en «pon 3 manzanas en la canasta»
     * sirven tres cualesquiera. Tocar cosas es dejarlas todas en un mismo lugar.
     */
    public function grade(array $prompt, array $secret, array $response): float
    {
        $given = $response['places'] ?? array_fill_keys($response['selected'] ?? [], '');
        $expected = $secret['places'] ?? array_fill_keys($secret['correct'], '');
        // Marcarlo todo contra una sola incorrecta daría casi todo el puntaje
        if (count($prompt['targets']) < 2 && count($given) === count($prompt['items']) && count($expected) < count($given)) {
            return 0;
        }

        $looks = array_map(fn (array $e): string => json_encode([$e['drawing'] ?? null, $e['text'] ?? null, $e['image']['id'] ?? null], JSON_THROW_ON_ERROR), array_column($prompt['elements'], null, 'id'));
        $count = function (array $places, bool $where) use ($looks): array {
            return array_count_values(array_map(fn (string $item, string $target): string => $looks[$item].($where ? $target : ''), array_keys($places), $places));
        };
        [$inPlace, $wanted] = [$count($given, true), $count($expected, true)];
        $hits = array_sum(array_map(fn (string $key, int $n): int => min($n, $inPlace[$key] ?? 0), array_keys($wanted), $wanted));
        [$used, $needed] = [$count($given, false), $count($expected, false)];
        $extra = array_sum(array_map(fn (string $key, int $n): int => max(0, $n - ($needed[$key] ?? 0)), array_keys($used), $used));

        return max(0, ($hits - $extra) / count($expected));
    }

    public function solution(array $secret): array
    {
        return isset($secret['places']) ? ['places' => $secret['places']] : ['selected' => $secret['correct']];
    }

    /** Con dos caminos nada más, fallar uno ya dice cuál era. */
    public function tries(array $prompt): int
    {
        $ways = $prompt['targets'] === [] ? count($prompt['items']) : count($prompt['items']) * count($prompt['targets']);

        return ! $prompt['many'] && $ways === 2 && count($prompt['targets']) !== 1 ? 1 : 2;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function look(array $row, int $i): array
    {
        return ['type' => $row['type'], ...match ($row['type']) {
            'drawing' => ['drawing' => $row['drawing']],
            'text' => ['text' => self::text($row['text']), 'color' => $row['color'] ?? 'ink', 'plate' => (bool) ($row['plate'] ?? false)],
            default => ['image' => self::needPicture($row['image'] ?? null, "elements.$i.image")],
        }];
    }

    /**
     * @param  list<string>  $items
     * @param  list<string>  $targets
     * @param  list<string>  $correct
     * @param  array<string, string>  $places
     */
    private static function playable(array $items, array $targets, array $correct, array $places): void
    {
        $problem = match (true) {
            $targets !== [] && $correct !== [] => 'Esta lámina es de arrastrar: cambia lo que se toca como correcto por algo que se arrastra.',
            $targets !== [] && $places === [] => 'Marca al menos una cosa que se arrastre a su lugar.',
            count($targets) > 6 => 'Marca hasta 6 lugares donde dejar cosas.',
            $targets === [] && $correct === [] => 'Marca cuál es la correcta.',
            $targets === [] && count($correct) === count($items) => 'Marca también al menos una que no sea correcta.',
            count($items) > 12 => 'Deja hasta 12 cosas para tocar o arrastrar. Las demás pueden adornar.',
            default => null,
        };
        if ($problem !== null) {
            self::fail('elements', $problem);
        }
    }
}
