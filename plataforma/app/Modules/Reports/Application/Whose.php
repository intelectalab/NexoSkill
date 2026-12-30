<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\OwnFields;

/**
 * De quiénes se mira un informe: una sección, o quienes tienen ciertos datos propios de la institución.
 *
 * @phpstan-type Scope array{group: string|null, own: array<array-key, mixed>, from: string|null, to: string|null}
 */
final readonly class Whose
{
    public function __construct(private CourseStanding $standing, private OwnFields $own) {}

    /**
     * @param  Scope  $scope
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    public function among(array $scope, array $studentIds): array
    {
        $mine = $this->standing->among($scope['group'] === null ? null : [$scope['group']], $studentIds);
        $having = $this->own->having($scope['own']);

        return $having === null ? $mine : array_values(array_intersect($mine, $having));
    }

    /**
     * Lo mismo, con lo que ya se sabe de cada alumno.
     *
     * @template T of array{student_id: string}
     *
     * @param  Scope  $scope
     * @param  list<T>  $students
     * @return list<T>
     */
    public function only(array $scope, array $students): array
    {
        $mine = array_flip($this->among($scope, array_column($students, 'student_id')));

        return array_values(array_filter($students, fn (array $s): bool => isset($mine[$s['student_id']])));
    }
}
