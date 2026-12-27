<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Database\Connection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Novedades de NexoSkill: las escribe el equipo y las lee el personal de todas las instituciones. */
final readonly class NewsStore
{
    /** Las de hace más tiempo ya no son novedad. */
    private const int DAYS = 90;

    /** @return list<array{id: string, title: string, body: string, visible: bool, at: string}> */
    public function all(): array
    {
        return $this->told($this->db()->table('platform_news')->orderByDesc('created_at')->orderBy('id')->limit(200)->get()->all());
    }

    /** @return list<array{id: string, title: string, body: string, visible: bool, at: string}> */
    public function visible(): array
    {
        return $this->told($this->db()->table('platform_news')->where('is_visible', true)->where('created_at', '>', now()->subDays(self::DAYS))->orderByDesc('created_at')->orderBy('id')->limit(10)->get()->all());
    }

    /** @param array{title: string, body: string, is_visible: bool} $values */
    public function save(?string $id, array $values): void
    {
        if ($id === null) {
            $this->db()->table('platform_news')->insert($values);
        } else {
            abort_if($this->db()->table('platform_news')->where('id', $id)->update($values) === 0, 404);
        }
    }

    public function remove(string $id): void
    {
        abort_if($this->db()->table('platform_news')->where('id', $id)->delete() === 0, 404);
    }

    /**
     * @param  array<int, stdClass>  $rows
     * @return list<array{id: string, title: string, body: string, visible: bool, at: string}>
     */
    private function told(array $rows): array
    {
        return array_values(array_map(fn (stdClass $n): array => ['id' => (string) $n->id, 'title' => (string) $n->title, 'body' => (string) $n->body, 'visible' => (bool) $n->is_visible, 'at' => Carbon::parse((string) $n->created_at)->toIso8601String()], $rows));
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
