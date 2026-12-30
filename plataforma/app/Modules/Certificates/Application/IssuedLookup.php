<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Certificates\Application\Contracts\IssuedCertificates;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final readonly class IssuedLookup implements IssuedCertificates
{
    public function has(string $studentId, string $courseId, ?string $settingId = null): bool
    {
        return DB::table('certificates')->where('student_id', $studentId)->where('course_id', $courseId)->when($settingId !== null, fn (Builder $q) => $q->where('setting_id', $settingId))->whereNull('revoked_at')->exists();
    }

    public function holders(array $courseIds): array
    {
        /** @var array<string, list<string>> */
        return $courseIds === [] ? [] : DB::table('certificates')->whereIn('course_id', $courseIds)->whereNull('revoked_at')->get(['course_id', 'student_id'])->groupBy('course_id')
            ->map(fn (Collection $c): array => array_values($c->pluck('student_id')->unique()->all()))->all();
    }
}
