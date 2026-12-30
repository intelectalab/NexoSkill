<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use stdClass;

/** Los artículos del blog. Uno sin fecha es un borrador, y con fecha futura espera su día. */
final class PostStore
{
    private const array CARD = ['p.id', 'p.slug', 'p.title', 'p.summary', 'k.name as category', 'p.image_path', 'p.published_at'];

    /** @return list<array<string, mixed>> lo que cualquiera lee, de lo más nuevo a lo más antiguo */
    public function published(int $limit): array
    {
        return array_values($this->visible()->orderByDesc('p.published_at')->orderBy('p.id')->limit($limit)->get(self::CARD)->map(self::card(...))->all());
    }

    /** @return array<string, mixed> */
    public function read(string $slug): array
    {
        $post = $this->visible()->where('p.slug', $slug)->first([...self::CARD, 'p.body']) ?? abort(404);

        return [...self::card($post), 'body' => $post->body];
    }

    /** @return list<array<string, mixed>> también los borradores, primero */
    public function all(): array
    {
        return array_values($this->named()->orderByRaw('p.published_at desc nulls first')->orderByDesc('p.updated_at')->limit(500)->get([...self::CARD, 'p.body'])->map(fn (stdClass $p): array => [...self::card($p), 'body' => $p->body])->all());
    }

    /** @param array<string, string|null> $post  `category`: su nombre; si no está en la lista, se agrega */
    public function save(?string $id, array $post, string $adminId): string
    {
        return $this->db()->transaction(function () use ($id, $post, $adminId): string {
            $category = $this->category((string) $post['category']);
            unset($post['category']);
            $values = [...$post, 'category_id' => $category, 'updated_by' => $adminId, 'updated_at' => now()];
            if ($id === null) {
                $this->query()->insert([...$values, 'id' => $id = (string) Str::uuid()]);
            } else {
                abort_if($this->query()->where('id', $id)->update($values) === 0, 404);
                $this->sweep();
            }

            return $id;
        });
    }

    /** «guías» y «Guías» son la misma. */
    private function category(string $name): string
    {
        $categories = $this->db()->table('platform_post_categories');
        $categories->clone()->insertOrIgnore(['name' => $name]);

        return (string) $categories->whereRaw('lower(name) = lower(?)', [$name])->value('id');
    }

    /** Una categoría sin artículos no se ve en ningún lado: se va sola, y así una mal escrita no se queda en la lista. */
    private function sweep(): void
    {
        $this->db()->table('platform_post_categories as k')->whereNotExists(fn (Builder $q) => $q->from('platform_posts as p')->whereColumn('p.category_id', 'k.id'))->delete();
    }

    /** Reemplaza la imagen, o la quita si no llega ninguna. */
    public function saveImage(string $id, ?string $webp): void
    {
        $before = $this->query()->where('id', $id)->first(['image_path']) ?? abort(404);
        $path = $webp === null ? null : 'platform/blog/'.Str::uuid7().'.webp';
        $disk = Storage::disk(config()->string('filesystems.files_disk'));
        $path === null || $disk->put($path, (string) $webp);
        $this->query()->where('id', $id)->update(['image_path' => $path]);
        $before->image_path === null || $disk->delete($before->image_path);
    }

    public function delete(string $id): void
    {
        $this->saveImage($id, null);
        $this->query()->where('id', $id)->delete();
        $this->sweep();
    }

    /** La de un borrador la ve solo quien tiene su dirección, que no se puede adivinar. */
    public function imagePath(string $name): ?string
    {
        $path = "platform/blog/$name.webp";

        return $this->query()->where('image_path', $path)->exists() ? $path : null;
    }

    private function visible(): Builder
    {
        return $this->named()->where('p.published_at', '<=', now());
    }

    private function named(): Builder
    {
        return $this->db()->table('platform_posts as p')->join('platform_post_categories as k', 'k.id', '=', 'p.category_id');
    }

    private function query(): Builder
    {
        return $this->db()->table('platform_posts');
    }

    /** @return array<string, mixed> */
    private static function card(stdClass $p): array
    {
        return ['id' => $p->id, 'slug' => $p->slug, 'title' => $p->title, 'summary' => $p->summary, 'category' => $p->category, 'published_at' => $p->published_at,
            'image' => $p->image_path === null ? null : '/api/v1/landing/posts/images/'.basename((string) $p->image_path, '.webp')];
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
