<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Certificates\Application\Contracts\IssuedCertificates;
use Illuminate\Support\Facades\DB;

final readonly class IssuedLookup implements IssuedCertificates
{
    public function has(string $studentId, string $courseId): bool
    {
        return DB::table('certificates')->where('student_id', $studentId)->where('course_id', $courseId)->whereNull('revoked_at')->exists();
    }
}
