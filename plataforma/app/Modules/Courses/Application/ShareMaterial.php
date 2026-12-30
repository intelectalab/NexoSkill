<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\Events\MaterialShared;
use App\Modules\Courses\Domain\ItemType;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** La caja «Comparte con tus alumnos»: agrega todo junto o no agrega nada. */
final readonly class ShareMaterial
{
    public const array TYPES = [ItemType::Text, ItemType::Link, ItemType::Video, ItemType::File, ItemType::Audio];

    public function __construct(private CourseDraft $draft, private PublishCourse $publish, private Levels $levels) {}

    /**
     * Si los alumnos ya ven el curso al día, lo ven enseguida. Si hay otros cambios a medias, no se publican sin que el docente lo pida.
     *
     * @param  list<array<string, mixed>>  $items
     * @return bool si los alumnos ya lo ven
     */
    public function __invoke(string $courseId, string $sectionId, array $items, bool $publish): bool
    {
        $shown = DB::transaction(function () use ($courseId, $sectionId, $items, $publish): bool {
            // Dos a la vez: la segunda espera, y no confunde lo de la primera con cambios a medias
            $course = DB::table('courses as c')->leftJoin('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)
                ->lock('for update of c')->sole(['c.level', 'c.draft_changed_at', 'v.published_at']);
            $upToDate = $course->published_at !== null && $course->draft_changed_at <= $course->published_at;
            $kinder = $this->levels->isKinder($course->level);
            foreach ($items as $item) {
                $title = is_string($item['title'] ?? null) ? $item['title'] : '';
                if ($kinder && ItemType::tryFrom((string) ($item['type'] ?? ''))?->isForChildren() !== true) {
                    throw self::problem($title, 'no va en un curso de kinder.');
                }
                try {
                    $this->draft->saveItem($courseId, null, [...$item, 'section_id' => $sectionId]);
                } catch (ValidationException $e) {
                    throw self::problem($title, (string) collect($e->errors())->flatten()->first());
                }
            }
            if (! $publish || ! $upToDate) {
                return false;
            }
            $problem = ($this->publish)($courseId)['problem'];

            // Con un archivo que todavía se revisa, sale solo en cuanto termine
            return $problem === null || ! PublishCourse::isChecking($problem);
        });
        if ($shown) {
            event(new MaterialShared($courseId, (string) DB::table('courses')->where('id', $courseId)->value('title'), array_values(array_filter(array_column($items, 'title'), is_string(...)))));
        }

        return $shown;
    }

    private static function problem(string $title, string $why): ValidationException
    {
        return ValidationException::withMessages(['items' => "«{$title}»: {$why}"]);
    }
}
