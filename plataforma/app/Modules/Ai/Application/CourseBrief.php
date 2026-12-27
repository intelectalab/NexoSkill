<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Lo que alguien pidió al crear un curso con IA, además de su nombre y sus temas. */
final readonly class CourseBrief
{
    public const array LENGTHS = ['SHORT' => 120, 'MEDIUM' => 250, 'LONG' => 450];

    /** Los que se responden y se corrigen leyendo. */
    public const array KINDS = ['single', 'tf', 'multi'];

    /**
     * @param  string  $audience  para quién es
     * @param  int  $level  de 1 a 3
     * @param  'SHORT'|'MEDIUM'|'LONG'  $length  el de cada lección, y lo que se cobra por ella
     * @param  int  $questions  por tema
     * @param  bool  $story  para niños que todavía no leen: un cuento, sin preguntas
     */
    public function __construct(public string $audience, public int $level, public int $count, public string $length, public int $questions, public string $material, public bool $story) {}

    /** @param array<string, mixed> $row */
    public static function from(array $row): self
    {
        /** @var array{audience: string, level: int, count: int, length: 'SHORT'|'MEDIUM'|'LONG', questions: int, material: string, story: bool} $row */
        return new self($row['audience'], $row['level'], $row['count'], $row['length'], $row['questions'], $row['material'], $row['story']);
    }

    public function difficulty(): ?string
    {
        return $this->story ? null : ['BASIC', 'MIDDLE', 'ADVANCED'][$this->level - 1];
    }

    /** El nivel que les toca en el banco, que va de 1 a 5. */
    public function questionLevel(): int
    {
        return [1, 3, 4][$this->level - 1];
    }

    /** @return array<string, int> lo que cuesta escribir tantos temas */
    public function items(int $topics = 1): array
    {
        return [$this->length => $topics, ...($this->questions > 0 ? ['QUESTION' => $topics * $this->questions] : [])];
    }
}
