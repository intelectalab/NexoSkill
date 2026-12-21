<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Identificadores cortos al azar para opciones, fichas y espacios. Nunca en orden: si el docente
 * escribe la correcta primero, un «o1» la delataría.
 */
final class Ids
{
    private const string LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

    /** @var array<string, true> */
    private array $used = [];

    private readonly Randomizer $random;

    public function __construct(int $seed)
    {
        $this->random = new Randomizer(new Mt19937($seed));
    }

    /** Para lo que el servidor arma al azar, como una sopa de letras. */
    public function random(): Randomizer
    {
        return $this->random;
    }

    public function next(): string
    {
        do {
            $id = 'x'.$this->random->getBytesFromString(self::LETTERS, 5);
        } while (isset($this->used[$id]));

        $this->used[$id] = true;

        return $id;
    }

    /**
     * Una lista en un orden que no dice nada de cómo se escribió.
     *
     * @param  list<array{id: string, text: string}>  $rows
     * @return list<array{id: string, text: string}>
     */
    public static function scrambled(array $rows): array
    {
        usort($rows, fn (array $a, array $b): int => $a['id'] <=> $b['id']);

        return $rows;
    }
}
