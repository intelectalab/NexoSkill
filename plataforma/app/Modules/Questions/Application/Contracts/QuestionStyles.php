<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Con qué estilo se ven las preguntas: uno de los que trae el producto o uno propio de la institución. */
interface QuestionStyles
{
    public const array BUILT_IN = ['PLAIN', 'VIVID', 'INTENSE', 'NEON', 'PASTEL', 'GRADIENT', 'CONTRAST'];

    /**
     * El que queda guardado: el mismo o, si era uno propio que ya se quitó, aquel del que partió.
     *
     * @param  string  $field  dónde se dice que no existe
     */
    public function settle(string $style, string $field = 'style'): string;

    /** El que trae el producto y más se le parece: sirve también en otra institución. */
    public function base(string $style): string;
}
