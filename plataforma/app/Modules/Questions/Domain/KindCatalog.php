<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use App\Modules\Questions\Domain\Kinds\AudioDialog;
use App\Modules\Questions\Domain\Kinds\AudioSingle;
use App\Modules\Questions\Domain\Kinds\Balance;
use App\Modules\Questions\Domain\Kinds\BeamDiagram;
use App\Modules\Questions\Domain\Kinds\BeforeAfter;
use App\Modules\Questions\Domain\Kinds\Board;
use App\Modules\Questions\Domain\Kinds\BranchedStory;
use App\Modules\Questions\Domain\Kinds\BuildChart;
use App\Modules\Questions\Domain\Kinds\CaseTrueFalse;
use App\Modules\Questions\Domain\Kinds\Circuit;
use App\Modules\Questions\Domain\Kinds\Classify;
use App\Modules\Questions\Domain\Kinds\ClinicalCase;
use App\Modules\Questions\Domain\Kinds\CompareDocs;
use App\Modules\Questions\Domain\Kinds\CriticalOrder;
use App\Modules\Questions\Domain\Kinds\Crossword;
use App\Modules\Questions\Domain\Kinds\CurveDrag;
use App\Modules\Questions\Domain\Kinds\Dictation;
use App\Modules\Questions\Domain\Kinds\DragWords;
use App\Modules\Questions\Domain\Kinds\EquationFunction;
use App\Modules\Questions\Domain\Kinds\Essay;
use App\Modules\Questions\Domain\Kinds\FindInImage;
use App\Modules\Questions\Domain\Kinds\FoldBox;
use App\Modules\Questions\Domain\Kinds\HeartSound;
use App\Modules\Questions\Domain\Kinds\Integral;
use App\Modules\Questions\Domain\Kinds\Interval;
use App\Modules\Questions\Domain\Kinds\LabelImage;
use App\Modules\Questions\Domain\Kinds\LetterFormula;
use App\Modules\Questions\Domain\Kinds\MarkWords;
use App\Modules\Questions\Domain\Kinds\MatchCharts;
use App\Modules\Questions\Domain\Kinds\Matching;
use App\Modules\Questions\Domain\Kinds\Matrix;
use App\Modules\Questions\Domain\Kinds\MemoryPairs;
use App\Modules\Questions\Domain\Kinds\Multi;
use App\Modules\Questions\Domain\Kinds\Numeric;
use App\Modules\Questions\Domain\Kinds\Ordering;
use App\Modules\Questions\Domain\Kinds\PaintParts;
use App\Modules\Questions\Domain\Kinds\PausedScene;
use App\Modules\Questions\Domain\Kinds\PriorityOrder;
use App\Modules\Questions\Domain\Kinds\Puzzle;
use App\Modules\Questions\Domain\Kinds\Quantity;
use App\Modules\Questions\Domain\Kinds\RangeCheck;
use App\Modules\Questions\Domain\Kinds\Reading;
use App\Modules\Questions\Domain\Kinds\RecallCards;
use App\Modules\Questions\Domain\Kinds\SafeLadder;
use App\Modules\Questions\Domain\Kinds\ShortText;
use App\Modules\Questions\Domain\Kinds\Single;
use App\Modules\Questions\Domain\Kinds\Speak;
use App\Modules\Questions\Domain\Kinds\SplitQuantity;
use App\Modules\Questions\Domain\Kinds\Stages;
use App\Modules\Questions\Domain\Kinds\StepByStep;
use App\Modules\Questions\Domain\Kinds\Surface;
use App\Modules\Questions\Domain\Kinds\SymbolicFormula;
use App\Modules\Questions\Domain\Kinds\Tangent;
use App\Modules\Questions\Domain\Kinds\TimeAttack;
use App\Modules\Questions\Domain\Kinds\TimeFunction;
use App\Modules\Questions\Domain\Kinds\Timeline;
use App\Modules\Questions\Domain\Kinds\TouchImage;
use App\Modules\Questions\Domain\Kinds\TraceMark;
use App\Modules\Questions\Domain\Kinds\TraceMeasure;
use App\Modules\Questions\Domain\Kinds\TrueFalse;
use App\Modules\Questions\Domain\Kinds\TypicalOptions;
use App\Modules\Questions\Domain\Kinds\UnitCalculation;
use App\Modules\Questions\Domain\Kinds\ValueSet;
use App\Modules\Questions\Domain\Kinds\WordSearch;
use App\Modules\Questions\Domain\Kinds\WordWheel;
use App\Modules\Questions\Domain\Kinds\WorkedSolution;
use InvalidArgumentException;

/** Los tipos que ya funcionan. Los códigos son los de la tabla question_kinds. */
final class KindCatalog
{
    private const array KINDS = [
        'single' => Single::class,
        'tf' => TrueFalse::class,
        'multi' => Multi::class,
        'match' => Matching::class,
        'order' => Ordering::class,
        'drag_words' => DragWords::class,
        'essay' => Essay::class,
        'numeric' => Numeric::class,
        'short_text' => ShortText::class,
        'reading' => Reading::class,
        'audio_single' => AudioSingle::class,
        'dictation' => Dictation::class,
        'audio_dialog' => AudioDialog::class,
        'speak' => Speak::class,
        'drag_classify' => Classify::class,
        'mark_words' => MarkWords::class,
        'crossword' => Crossword::class,
        'wordsearch' => WordSearch::class,
        'memory_pairs' => MemoryPairs::class,
        'recall_cards' => RecallCards::class,
        'time_attack' => TimeAttack::class,
        'branched_story' => BranchedStory::class,
        'paused_scene' => PausedScene::class,
        'find_image' => FindInImage::class,
        'compare_slider' => BeforeAfter::class,
        'timeline' => Timeline::class,
        'build_chart' => BuildChart::class,
        'hotspot' => TouchImage::class,
        'branched_clinical' => ClinicalCase::class,
        'slider_lab' => SafeLadder::class,
        'board' => Board::class,
        'symbolic' => SymbolicFormula::class,
        'stepwise' => StepByStep::class,
        'balance' => Balance::class,
        'paint_parts' => PaintParts::class,
        'curve_drag' => CurveDrag::class,
        'quantity' => Quantity::class,
        'multi_stage' => Stages::class,
        'match_chart' => MatchCharts::class,
        'worked_solution' => WorkedSolution::class,
        'multi_part' => Circuit::class,
        'trace_mark' => TraceMark::class,
        'heart_sound' => HeartSound::class,
        'trace_measure' => TraceMeasure::class,
        'fold_box' => FoldBox::class,
        'tangent' => Tangent::class,
        'integral' => Integral::class,
        'letter_formula' => LetterFormula::class,
        'split_quantity' => SplitQuantity::class,
        'param_single' => TypicalOptions::class,
        'param_tf' => CaseTrueFalse::class,
        'matrix' => Matrix::class,
        'value_set' => ValueSet::class,
        'interval' => Interval::class,
        'diagram_draw' => BeamDiagram::class,
        'surface_3d' => Surface::class,
        'time_function' => TimeFunction::class,
        'satisfies' => EquationFunction::class,
        'unit_calc' => UnitCalculation::class,
        'compare_docs' => CompareDocs::class,
        'critical_order' => CriticalOrder::class,
        'priority_order' => PriorityOrder::class,
        'range_check' => RangeCheck::class,
        'label_image' => LabelImage::class,
        'word_wheel' => WordWheel::class,
        'puzzle' => Puzzle::class,
    ];

    /** Los que calcula el servicio de matemática: el plan puede no traerlos. */
    public const array MATH = ['symbolic', 'stepwise', 'quantity', 'split_quantity', 'multi_stage', 'param_single', 'param_tf', 'letter_formula', 'integral', 'matrix', 'value_set', 'multi_part', 'time_function', 'satisfies', 'interval'];

    /** Para jugar, explorar y decidir. */
    public const array GAMES = ['drag_classify', 'mark_words', 'crossword', 'wordsearch', 'memory_pairs', 'recall_cards', 'time_attack', 'word_wheel', 'puzzle', 'branched_story', 'paused_scene', 'find_image', 'compare_slider', 'timeline', 'build_chart', 'board'];

    public const array HEALTH = ['hotspot', 'trace_mark', 'heart_sound', 'trace_measure', 'branched_clinical', 'slider_lab'];

    /** Los que un plan puede no traer, por la clave que lo dice. Solo se pide al crear: lo que ya existe sigue igual. */
    public const array BY_PLAN = ['MATH' => self::MATH, 'GAMES' => self::GAMES, 'HEALTH' => self::HEALTH];

    /** Con qué clave del plan se incluye. Null: lo traen todos. */
    public static function planKey(string $code): ?string
    {
        return array_find_key(self::BY_PLAN, fn (array $codes): bool => in_array($code, $codes, true));
    }

    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys(self::KINDS);
    }

    /**
     * Los que sirven para practicar: se corrigen solos y de una vez. Un juego necesita su partida y se juega en una actividad.
     *
     * @return list<string>
     */
    public static function practicable(): array
    {
        return array_values(array_filter(self::codes(), fn (string $code): bool => ! is_a(self::KINDS[$code], Game::class, true) && ! is_a(self::KINDS[$code], Reviewed::class, true)));
    }

    /**
     * Los que sirven para evaluar: un juego dice al momento si acertó.
     *
     * @return list<string>
     */
    public static function examinable(): array
    {
        return array_values(array_filter(self::codes(), fn (string $code): bool => ! is_a(self::KINDS[$code], Game::class, true)));
    }

    public static function get(string $code): Kind
    {
        $class = self::KINDS[$code] ?? throw new InvalidArgumentException("Tipo de actividad desconocido: $code");

        return new $class;
    }
}
