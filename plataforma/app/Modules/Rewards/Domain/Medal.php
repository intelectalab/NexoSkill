<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Domain;

/** Los dibujos que puede llevar una insignia. El trazo lo pone la pantalla. */
final class Medal
{
    public const array DRAWINGS = ['medal', 'star', 'trophy', 'rocket', 'book', 'brain', 'flame', 'crown', 'leaf', 'heart', 'puzzle', 'target', 'flask', 'globe', 'music', 'pencil'];

    public const int COLORS = 5;
}
