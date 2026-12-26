<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application;

use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Los simulacros de un curso que empieza desde otro, con las preguntas de su propio banco. Sin intentos ni avisos. */
final readonly class CopyMocks
{
    public function __construct(private TenantContext $context, private MockShelf $shelf) {}

    public function handle(CourseCopied $event): void
    {
        $day = fn (?string $at): ?string => $at === null ? null : Carbon::parse($at)->addDays($event->days)->utc()->toIso8601String();
        foreach ($this->shelf->all()->where('course_id', $event->from) as $mock) {
            $id = (string) Str::uuid7();
            DB::table('mock_exams')->insert([...array_diff_key((array) $mock, ['created_at' => 1]), 'id' => $id, 'course_id' => $event->to,
                'opens_at' => $day($mock->opens_at), 'closes_at' => $day($mock->closes_at), 'created_by' => $this->context->userId()]);
            $this->shelf->putAreas($id, array_map(fn (array $a): array => [...$a,
                'topics' => array_map(fn (string $t): string => $event->topics[$t] ?? $t, $a['topics']),
                'questions' => array_map(fn (string $q): string => $event->questions[$q] ?? $q, $a['questions'])], $this->shelf->areas([$mock->id])[$mock->id] ?? []));
        }
    }
}
