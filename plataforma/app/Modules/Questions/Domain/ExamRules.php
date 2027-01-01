<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Las reglas con las que se rinde un intento. Se fijan al empezar. Un cuestionario publicado antes de que existieran,
 * y un simulacro, van con las de siempre: todo junto, de ida y vuelta, y se corrige al final.
 */
final readonly class ExamRules
{
    /** Al ir comprobando, cuántas veces puede probar cada pregunta. */
    public const int TRIES = 3;

    /**
     * @param  string  $behaviour  DEFERRED, IMMEDIATE o INTERACTIVE
     * @param  int  $perPage  0: todas juntas
     * @param  bool  $sequential  solo avanza
     * @param  string  $expired  SUBMIT, GRACE o DISCARD
     * @param  float  $wrongPenalty  % del puntaje de la pregunta que resta fallarla
     * @param  bool  $partial  si vale lo que acertó a medias
     * @param  string  $layout  AUTO, TILES, GRID o LIST: solo cambia cómo se ve
     * @param  string  $style  uno de QuestionStyles::BUILT_IN, o el id de uno propio
     * @param  int|null  $questionSeconds  cuánto hay para cada pregunta. Solo si va de una en una y sin volver
     */
    public function __construct(
        public string $behaviour = 'DEFERRED',
        public int $perPage = 1,
        public bool $sequential = false,
        public string $expired = 'SUBMIT',
        public float $wrongPenalty = 0,
        public bool $partial = true,
        public ?int $maxExits = null,
        public string $layout = 'AUTO',
        public string $style = 'PLAIN',
        public ?int $questionSeconds = null,
    ) {}

    /** @param array<string, mixed> $config lo publicado, o lo que se guardó en el intento */
    public static function of(array $config): self
    {
        $timed = ($config['sequential'] ?? false) && (int) ($config['per_page'] ?? 1) === 1 && isset($config['question_seconds']);

        return new self(
            $config['behaviour'] ?? 'DEFERRED', (int) ($config['per_page'] ?? 1), (bool) ($config['sequential'] ?? false), $config['expired'] ?? 'SUBMIT',
            (float) ($config['wrong_penalty'] ?? 0), (bool) ($config['partial'] ?? true), isset($config['max_exits']) ? (int) $config['max_exits'] : null,
            $config['layout'] ?? 'AUTO', $config['style'] ?? 'PLAIN', $timed ? (int) $config['question_seconds'] : null,
        );
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return ['behaviour' => $this->behaviour, 'per_page' => $this->perPage, 'sequential' => $this->sequential, 'expired' => $this->expired,
            'wrong_penalty' => $this->wrongPenalty, 'partial' => $this->partial, 'max_exits' => $this->maxExits,
            'layout' => $this->layout, 'style' => $this->style, 'question_seconds' => $this->questionSeconds];
    }

    /**
     * Qué parte del puntaje vale una pregunta ya cerrada. Con reintentos, cada fallo resta un tercio y cuenta lo mejor.
     * Solo un error completo descuenta: lo que acertó a medias, nunca.
     *
     * @param  list<float>  $fractions  lo que logró en cada respuesta, en orden
     */
    public function worth(array $fractions): float
    {
        $worth = 0.0;
        foreach ($fractions as $i => $fraction) {
            $counted = $fraction >= 1 || $this->partial ? $fraction : 0.0;
            $worth = max($worth, $counted * max(0, self::TRIES - $i) / self::TRIES);
        }

        return $fractions !== [] && max($fractions) <= 0 ? -$this->wrongPenalty / 100 : round($worth, 5);
    }

    public function page(int $position): int
    {
        return $this->perPage === 0 ? 1 : intdiv($position - 1, $this->perPage) + 1;
    }

    /** @param list<array{from: float|int, text: string}> $bands */
    public static function message(array $bands, ?float $percent): ?string
    {
        if ($percent === null) {
            return null;
        }
        usort($bands, fn (array $a, array $b): int => $b['from'] <=> $a['from']);
        foreach ($bands as $band) {
            if ($percent >= $band['from']) {
                return $band['text'];
            }
        }

        return null;
    }
}
