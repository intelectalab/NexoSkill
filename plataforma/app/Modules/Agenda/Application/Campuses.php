<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\OpenCampuses;
use Illuminate\Support\Facades\DB;
use stdClass;

final class Campuses implements OpenCampuses
{
    public function all(): array
    {
        return array_values(DB::table('campuses')->where('is_open', true)->orderBy('name')->get(['name', 'address'])
            ->map(fn (stdClass $c): array => ['name' => (string) $c->name, 'address' => is_string($c->address) ? $c->address : null])->all());
    }
}
