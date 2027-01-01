import { balance } from './balance';
import { beamDiagram } from './beam';
import { board } from './board';
import { buildChart } from './chart';
import { circuit } from './circuit';
import { classify } from './classify';
import { clinicalCase } from './clinical';
import { compareImages } from './compare';
import { compareDocs } from './compareDocs';
import { crossword } from './crossword';
import { curveDrag } from './curve';
import type { AnyKind } from './define';
import { dragWords } from './dragWords';
import { stepwise, symbolic, workedSolution } from './formulas';
import { foldBox } from './foldBox';
import { memoryPairs, recallCards, timeAttack } from './games';
import { heartSound, traceMark, traceMeasure } from './heart';
import { labelImage } from './labelImage';
import { safeLadder } from './ladder';
import { markWords } from './markWords';
import { matchChart } from './matchChart';
import { matching } from './matching';
import { matrix } from './matrix';
import { multi, single } from './options';
import { ordering } from './ordering';
import { paintParts } from './paint';
import { multiStage, quantity } from './quantity';
import { criticalOrder, priorityOrder } from './procedure';
import { audioDialog, audioSingle, reading } from './questionnaire';
import { puzzle } from './puzzle';
import { rangeCheck } from './rangeCheck';
import { findImage, touchImage } from './spots';
import { branchedStory, pausedScene } from './story';
import { surface } from './surface';
import { tangent } from './tangent';
import { timeline } from './timeline';
import { trueFalse } from './trueFalse';
import { caseTrueFalse, integral, letterFormula, typicalOptions } from './typical';
import { unitCalc } from './unitCalc';
import { equationFunction, interval, splitQuantity, valueSet } from './values';
import { dictation, speak } from './voice';
import { timeFunction } from './wave';
import { wordWheel } from './wheel';
import { wordSearch } from './wordSearch';
import { essay, numeric, shortText } from './written';

/** Los grupos, con todos sus tipos. Las básicas van primero. */
export const groups: { name: string; kinds: Record<string, AnyKind> }[] = [
  {
    name: 'Para cualquier curso',
    kinds: {
      single,
      tf: trueFalse,
      multi,
      match: matching,
      order: ordering,
      drag_words: dragWords,
      essay,
      numeric,
      short_text: shortText,
    },
  },
  {
    name: 'Lectura e idiomas',
    kinds: { reading, audio_single: audioSingle, dictation, audio_dialog: audioDialog, speak },
  },
  {
    name: 'Matemática',
    kinds: {
      symbolic,
      stepwise,
      balance,
      paint_parts: paintParts,
      curve_drag: curveDrag,
      quantity,
      multi_stage: multiStage,
      match_chart: matchChart,
      worked_solution: workedSolution,
      multi_part: circuit,
      fold_box: foldBox,
      tangent,
    },
  },
  {
    name: 'Ingeniería',
    kinds: {
      integral,
      letter_formula: letterFormula,
      split_quantity: splitQuantity,
      param_single: typicalOptions,
      param_tf: caseTrueFalse,
      matrix,
      value_set: valueSet,
      interval,
      diagram_draw: beamDiagram,
      surface_3d: surface,
      time_function: timeFunction,
      satisfies: equationFunction,
    },
  },
  {
    name: 'Trabajo y procedimientos',
    kinds: {
      unit_calc: unitCalc,
      compare_docs: compareDocs,
      critical_order: criticalOrder,
      priority_order: priorityOrder,
      range_check: rangeCheck,
      label_image: labelImage,
    },
  },
  {
    name: 'Salud y trabajo',
    kinds: {
      hotspot: touchImage,
      trace_mark: traceMark,
      heart_sound: heartSound,
      trace_measure: traceMeasure,
      branched_clinical: clinicalCase,
      slider_lab: safeLadder,
    },
  },
  {
    name: 'Juegos que enseñan',
    kinds: {
      drag_classify: classify,
      mark_words: markWords,
      crossword,
      wordsearch: wordSearch,
      memory_pairs: memoryPairs,
      recall_cards: recallCards,
      time_attack: timeAttack,
      word_wheel: wordWheel,
      puzzle,
    },
  },
  {
    name: 'Explorar y decidir',
    kinds: {
      branched_story: branchedStory,
      paused_scene: pausedScene,
      find_image: findImage,
      compare_slider: compareImages,
      timeline,
      build_chart: buildChart,
      board,
    },
  },
];

export const kinds: Record<string, AnyKind> = Object.assign({}, ...groups.map((g) => g.kinds));
