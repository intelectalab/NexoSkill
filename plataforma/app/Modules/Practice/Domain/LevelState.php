<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

/** El dominio de un nivel. Dos aciertos seguidos a la primera lo dominan; un error lo deja por repasar. */
final readonly class LevelState
{
    /** Cuántos aciertos seguidos a la primera hacen falta, también para sacar una pregunta de los errores. */
    public const int STREAK = 2;

    /** @param 'STARTED'|'REVIEW'|'MASTERED' $state */
    public function __construct(public string $state = 'STARTED', public int $streak = 0) {}

    public function after(Answer $answer): self
    {
        $streak = $answer === Answer::Clean ? $this->streak + 1 : 0;

        return new self(match (true) {
            $answer === Answer::Wrong => 'REVIEW',
            $streak >= self::STREAK => 'MASTERED',
            // Un acierto con pista no domina, pero tampoco quita lo que ya dominaba
            default => $this->state,
        }, min($streak, self::STREAK));
    }

    /**
     * El estado del tema, según los niveles que tienen preguntas.
     *
     * @param  list<string>  $levels
     */
    public static function ofTopic(array $levels): string
    {
        return match (true) {
            $levels !== [] && array_unique($levels) === ['MASTERED'] => 'MASTERED',
            in_array('REVIEW', $levels, true) => 'REVIEW',
            array_diff($levels, ['NONE']) !== [] => 'STARTED',
            default => 'NONE',
        };
    }
}
