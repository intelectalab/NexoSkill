<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use Illuminate\Support\Facades\DB;

/** Quién ve cada elemento: todos los del curso o solo algunas secciones. */
final readonly class Audience
{
    /** @return list<string> */
    public static function groupsOf(string $studentId): array
    {
        /** @var list<string> */
        return DB::table('group_members')->where('user_id', $studentId)->pluck('group_id')->all();
    }

    /**
     * @param  list<string>|null  $groups  null: todos
     * @param  list<string>  $mine
     */
    public static function sees(?array $groups, array $mine): bool
    {
        return $groups === null || array_intersect($groups, $mine) !== [];
    }

    /**
     * El curso publicado sin lo que es de otras secciones.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>
     */
    public static function cut(array $snapshot, string $studentId): array
    {
        $mine = null;
        foreach ($snapshot['sections'] as $i => $section) {
            if (array_filter(array_column($section['items'], 'groups')) !== []) {
                $mine ??= self::groupsOf($studentId);
                $snapshot['sections'][$i]['items'] = array_values(array_filter($section['items'], fn (array $item): bool => self::sees($item['groups'] ?? null, $mine)));
            }
        }

        return $snapshot;
    }
}
