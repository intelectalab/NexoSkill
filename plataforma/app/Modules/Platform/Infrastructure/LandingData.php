<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Questions\Application\Contracts\QuestionCatalog;

/** Todo lo que necesita el sitio de ventas para mostrarse. */
final readonly class LandingData
{
    public function __construct(private LandingStore $store, private PostStore $posts, private QuestionCatalog $questions, private PlanStore $plans, private CreditStore $credits) {}

    /** @return array<string, mixed> */
    public function all(): array
    {
        return [
            ...$this->store->content(),
            'offered' => $this->plans->offered(),
            'credits' => $this->credits->offered(),
            'images' => (object) $this->store->images(),
            'kinds' => $this->questions->kinds(),
            'institutions' => $this->store->institutions(),
            'posts' => $this->posts->published(4),
        ];
    }
}
