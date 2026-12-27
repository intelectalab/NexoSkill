<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use Illuminate\Support\Str;

/**
 * Las preguntas que la IA leyó, en el formato fácil: las revisa y las guarda el mismo importador que lee un Word.
 * Ahí una sin respuesta marcada queda por revisar.
 */
final class ExamText
{
    /** Queda a la vista en la pregunta: así nadie publica una que habla de un dibujo que no está. */
    public const string FIGURE = '[Falta la figura del original]';

    /** @return array<string, mixed> */
    public static function schema(): array
    {
        $string = ['type' => 'string'];
        $yes = ['type' => 'boolean'];
        $list = fn (array $of): array => ['type' => 'array', 'items' => QuestionShapes::object($of)];

        return QuestionShapes::object(['questions' => $list(['text' => $string, 'options' => $list(['text' => $string, 'correct' => $yes]), 'answer' => $string, 'figure' => $yes]), 'more' => $yes, 'people' => $yes]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{text: string, count: int, figures: int, more: bool, people: bool}
     */
    public static function from(array $data, int $most): array
    {
        $written = [];
        $figures = 0;
        $all = is_array($data['questions'] ?? null) ? array_values($data['questions']) : [];
        foreach ($all as $q) {
            $stem = self::stem(is_array($q) ? $q['text'] ?? '' : '');
            if ($stem === '' || ! is_array($q)) {
                continue;
            }
            if (count($written) === $most) {
                $data['more'] = true;
                break;
            }
            if (($q['figure'] ?? false) === true) {
                $figures++;
                $stem .= ' '.self::FIGURE;
            }
            $written[] = $stem.self::below($q);
        }

        return ['text' => implode("\n\n", $written), 'count' => count($written), 'figures' => $figures, 'more' => ($data['more'] ?? false) === true, 'people' => ($data['people'] ?? false) === true];
    }

    /** @param array<array-key, mixed> $q */
    private static function below(array $q): string
    {
        $options = [];
        foreach (is_array($q['options'] ?? null) ? $q['options'] : [] as $option) {
            $text = is_array($option) ? rtrim(self::plain($option['text'] ?? ''), '* ') : '';
            $text === '' || $options[] = ['text' => $text, 'correct' => ($option['correct'] ?? false) === true];
        }
        $right = array_values(array_filter($options, fn (array $o): bool => $o['correct']));
        $names = array_map(fn (array $o): string => mb_strtolower(rtrim($o['text'], '.')), $options);
        sort($names);
        if (count($right) === 1 && $names === ['falso', 'verdadero']) {
            return "\n".Str::ucfirst(mb_strtolower(rtrim($right[0]['text'], '.')));
        }
        if ($options !== []) {
            return implode('', array_map(fn (array $o): string => "\n".($o['correct'] ? '* ' : '- ').$o['text'], $options));
        }
        $answer = self::plain($q['answer'] ?? '');

        return $answer === '' ? '' : "\n= $answer";
    }

    /** Sin el número que traía, y sin nada al inicio que el formato lea como otra cosa. */
    private static function stem(mixed $text): string
    {
        $text = (string) preg_replace('/^(?:pregunta\s*)?\d{1,3}\s*[.):-]+\s*(?=\D)/iu', '', self::plain($text));

        return (string) preg_replace(['/^(tema|caso)\s*:\s*/iu', '/^[-–•·○▪*=>.\s]+/u'], ['$1 ', ''], $text);
    }

    private static function plain(mixed $text): string
    {
        return Str::limit(Str::squish(str_replace('**', '', is_string($text) ? $text : '')), 3000, '…');
    }
}
