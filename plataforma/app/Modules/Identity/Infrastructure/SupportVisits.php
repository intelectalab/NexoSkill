<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Alguien de NexoSkill mira el aula para ayudar. La base decide si sigue abierta: aquí nadie la alarga. */
final readonly class SupportVisits
{
    public function __construct(private TenantContext $context) {}

    /** @return array{visit: string, person: string}|null qué visita es y con los permisos de quién se mira */
    public function enter(string $door): ?array
    {
        /** @var object{visit: string, person: string}|null $found */
        $found = DB::selectOne('select visit, person from app.enter_support_visit(?)', [hash('sha256', $door)]);

        return $found === null ? null : ['visit' => $found->visit, 'person' => $found->person];
    }

    public function who(string $visit): string
    {
        $name = $this->context->elevate(fn (): mixed => DB::table('support_visits')->where('id', $visit)->value('asked_name'));

        return is_string($name) ? $name : '';
    }

    public function until(string $visit): ?string
    {
        $until = DB::scalar('select app.support_visit_until(?)', [$visit]);

        return is_string($until) ? $until : null;
    }

    public function saw(string $visit, string $what): void
    {
        DB::select('select app.support_visit_saw(?, ?)', [$visit, $what]);
    }
}
