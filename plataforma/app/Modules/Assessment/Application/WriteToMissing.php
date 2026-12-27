<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\Deadlines;
use App\Modules\Assessment\Domain\Events\MissingWritten;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/** Un mensaje para quienes faltan, sin tener que buscarlos uno por uno. Quien ya entregó no lo recibe. */
final readonly class WriteToMissing
{
    /** Dos docentes, o dos toques, no le escriben a la misma gente varias veces en el día. */
    private const int HOURS = 12;

    public function __construct(private CourseDirectory $courses, private Deadlines $deadlines) {}

    /** @return int a cuántos les llega */
    public function __invoke(string $courseId, string $itemId, string $text): int
    {
        $this->courses->authorize($courseId);
        $item = $this->deadlines->of($courseId, $itemId) ?? abort(404);
        abort_if($item['kind'] === 'OTHER', 404);
        $missing = array_map(strval(...), array_keys(array_filter($item['people'], fn (array $p): bool => $p['state'] !== 'DONE')));
        if ($missing === []) {
            throw ValidationException::withMessages(['text' => 'Ya entregaron todos.']);
        }
        if (! Cache::add("missing:$itemId", true, now()->addHours(self::HOURS))) {
            throw ValidationException::withMessages(['text' => 'Hoy ya se les escribió. Espera a mañana.']);
        }
        event(new MissingWritten($courseId, $itemId, $item['title'], $missing, $text));

        return count($missing);
    }
}
