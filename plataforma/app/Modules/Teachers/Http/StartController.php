<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\Contracts\GroupFigures;
use App\Modules\Teachers\Application\Presentations;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Los primeros pasos en una cuenta de docente, y cuáles ya dio. */
final readonly class StartController
{
    public function __invoke(CourseDirectory $courses, GroupFigures $figures): JsonResponse
    {
        $mine = array_keys($courses->taught());
        $answers = 0;
        foreach ($mine as $id) {
            $answers = max($answers, $figures->of($id)['answers']);
        }

        $questions = DB::table('questions')->where('status', '<>', 'ARCHIVED')->exists();

        return new JsonResponse(['data' => [
            'questions' => $questions,
            // Lo que recibe al traer las primeras; null: no hay IA o ya los tiene
            'credits' => $questions || config()->string('services.ai.key') === '' ? null : ((int) DB::scalar("select app.limit_of('AI_CREDITS')") ?: null),
            'published' => array_filter($mine, fn (string $id): bool => $courses->published($id) !== null) !== [],
            'shared' => DB::table('guest_links')->exists(),
            'answers' => $answers, 'enough' => $answers >= Presentations::LEAST_ANSWERS, 'least' => Presentations::LEAST_ANSWERS,
            'presented' => DB::table('teacher_presentations')->exists(),
        ]]);
    }
}
