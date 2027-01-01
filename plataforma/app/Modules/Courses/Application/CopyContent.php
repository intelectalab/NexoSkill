<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Questions\Application\Contracts\BankCopies;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Duplicar un elemento o una sección, y traer elementos de otro curso. Todo queda en el borrador. */
final readonly class CopyContent
{
    public function __construct(private CourseDraft $draft, private CopyItems $copies, private GradedItems $graded, private BankCopies $banks, private Levels $levels) {}

    /** Queda debajo del original. */
    public function item(string $course, string $itemId): void
    {
        DB::transaction(function () use ($course, $itemId): void {
            $item = $this->items($course)[$itemId] ?? abort(404);
            $copy = $this->copies->copy($item, $course, $item['section_id'], ['questions' => [], 'topics' => []], title: self::named($item['title']));
            $this->copies->conditions($item['rule']['after'] === null ? [] : [$copy => $item['rule']['after']]);
            $this->copies->access($course, [$copy => $item['rule']['conditions']], fn (string $other): string => $other);
            $this->graded->copyGroups([$itemId => $copy]);
            $at = DB::table('course_items')->where('section_id', $item['section_id'])->orderBy('position')->orderBy('id')->pluck('id')->search($itemId);
            $this->draft->placeItem($copy, $item['section_id'], (int) $at + 1);
        });
    }

    /** Con todo lo que lleva. Queda debajo de la original. */
    public function section(string $course, string $sectionId): void
    {
        DB::transaction(function () use ($course, $sectionId): void {
            $sections = $this->draft->read($course)['sections'];
            $at = (int) array_search($sectionId, array_column($sections, 'id'), true);
            $section = $sections[$at];
            $copy = $this->draft->addSection($course, self::named($section['title']));
            $section['hidden'] && $this->draft->hideSection($copy, true);
            $section['opens_at'] === null || DB::table('course_sections')->where('id', $copy)->update(['opens_at' => $section['opens_at']]);
            $this->draft->openAs($copy, $section['opens_with'], $section['pass_percent']);
            $new = [];
            foreach ($section['items'] as $item) {
                $new[$item['id']] = $this->copies->copy($item, $course, $copy, ['questions' => [], 'topics' => []]);
            }
            // Lo que esperaba a algo de la sección espera a su copia; lo demás, a lo mismo que antes
            $this->copies->conditions(self::waiting($section['items'], $new, fn (string $other): string => $new[$other] ?? $other));
            $here = fn (string $other): string => $new[$other] ?? $other;
            $this->copies->access($course, self::sets($section['items'], $new), $here);
            // Si la sección pide algo suyo, la copia no se puede pedir a sí misma: eso ya no se dejó guardar
            $this->copies->sectionAccess($course, $copy, $section['conditions'], fn (string $other): string => $other);
            $this->graded->copyGroups($new);
            $this->draft->placeSection($copy, $at + 1);
        });
    }

    /**
     * Quien llama ya comprobó que puede editar los dos cursos. Las preguntas propias del otro curso se copian a este banco.
     *
     * @param  list<array{section_id: string|null, title: string, items: list<string>}>  $places  a qué módulo va cada cosa; sin módulo, a uno nuevo con ese título
     */
    public function bring(string $from, string $to, array $places): void
    {
        DB::transaction(function () use ($from, $to, $places): void {
            $ids = array_merge([], ...array_column($places, 'items'));
            // En el orden que tenían
            $chosen = array_values(array_intersect_key($this->items($from), array_flip($ids)));
            if (count($chosen) !== count($ids)) {
                throw ValidationException::withMessages(['items' => 'Algo de lo que elegiste ya no está en ese curso. Vuelve a abrirlo.']);
            }
            $course = DB::table('courses')->whereIn('id', [$from, $to])->get(['id', 'level', 'starts_on'])->keyBy('id');
            $kinder = $this->levels->isKinder($course[$to]->level);
            foreach ($chosen as $item) {
                if ($kinder && ! ItemType::from($item['type'])->isForChildren()) {
                    throw ValidationException::withMessages(['items' => "«{$item['title']}» no va en un curso de kinder."]);
                }
            }
            $days = $course[$from]->starts_on === null || $course[$to]->starts_on === null ? 0 : (int) Carbon::parse($course[$from]->starts_on)->diffInDays(Carbon::parse($course[$to]->starts_on));
            $asked = $topics = [];
            foreach ($chosen as $item) {
                array_push($asked, ...array_column($item['questions'], 'id'), ...array_column($item['graded']['questions'] ?? [], 'id'), ...array_filter(array_column($item['shared']['pauses'] ?? [], 'question_id')));
                $item['type'] === ItemType::Game->value && array_push($asked, ...array_column($item['shared']['questions'] ?? [], 'id'));
                array_push($topics, ...array_column($item['graded']['picks'] ?? [], 'topic'));
                $item['practice'] === null || $topics[] = $item['practice']['topic_id'];
            }
            $map = $this->banks->bring($from, $to, array_values(array_unique($asked)), array_values(array_unique($topics)));
            $new = $goes = [];
            foreach ($places as $place) {
                $goes += array_fill_keys($place['items'], $place['section_id'] ?? $this->draft->addSection($to, $place['title']));
            }
            foreach ($chosen as $item) {
                // El certificado de allá no lo da este curso: queda sin elegir y muestra el que haya
                $new[$item['id']] = $this->copies->copy([...$item, 'certificate_id' => null], $to, $goes[$item['id']], $map, $days, ahead: true);
            }
            $this->copies->conditions(self::waiting($chosen, $new, fn (string $other): ?string => $new[$other] ?? null));
            $this->copies->access($to, self::sets($chosen, $new), fn (string $other): ?string => $new[$other] ?? null);
        });
    }

    /** @return array<string, array<string, mixed>> los elementos del borrador, en su orden */
    private function items(string $course): array
    {
        return array_column(array_merge([], ...array_column($this->draft->read($course)['sections'], 'items')), null, 'id');
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     * @param  array<string, string>  $new
     * @param  callable(string): ?string  $of
     * @return array<string, string>
     */
    private static function waiting(array $items, array $new, callable $of): array
    {
        $after = [];
        foreach ($items as $item) {
            $required = $item['rule']['after'] === null ? null : $of($item['rule']['after']);
            if ($required !== null && isset($new[$item['id']])) {
                $after[$new[$item['id']]] = $required;
            }
        }

        return $after;
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     * @param  array<string, string>  $new
     * @return array<string, array<string, mixed>|null> de cada copia, las condiciones del original
     */
    private static function sets(array $items, array $new): array
    {
        $sets = [];
        foreach ($items as $item) {
            isset($new[$item['id']]) && $sets[$new[$item['id']]] = $item['rule']['conditions'];
        }

        return $sets;
    }

    private static function named(string $title): string
    {
        return mb_substr($title, 0, 150).' (copia)';
    }
}
