import type { FileInfo } from '../../files';
import type { QuizSettings, TaskSettings } from '../../grades/api';
import { modeOf } from '../../grades/exam';
import { emptyQuiz } from '../../grades/QuizFields';
import { emptyTask } from '../../grades/TaskFields';
import { type AnySettings, isShared, type SharedSettings } from '../../participation/api';
import { startShared, toSend } from '../../participation/SharedFields';
import { type Face, faceOf } from '../../questions/presentation';
import type { Picked } from '../../questions/QuestionPicker';
import { toScene } from '../../questions/board/lookOnly';
import { emptyScorm, type ScormSettings } from '../../scorm/api';
import { emptyExternal, type ExternalSettings } from '../../tools/api';
import type { DraftItem, ItemInput, ItemType, LinkPreview, LinkShow, Page, Rule } from '../api';
import type { PracticeChoice } from '../PracticeFields';
import { type EditedSlide, startSlides } from '../SlidesField';
import { texts } from '../texts';

/** Todo lo que se escribe en el formulario de un elemento, sea del tipo que sea. */
export interface Values {
  section: string;
  title: string;
  text: string;
  url: string;
  show: LinkShow;
  /** Cuál de los certificados del curso muestra. */
  certificate: string | null;
  /** Cómo se presenta el sitio. Un borrador de antes no lo trae. */
  preview?: LinkPreview | null;
  download: boolean;
  file: FileInfo | null;
  folder: FileInfo[];
  pages: Page[];
  slides: EditedSlide[];
  chosen: Picked[];
  /** Cómo se ven las preguntas de una actividad. Un borrador de antes no lo trae. */
  face?: Face;
  quiz: QuizSettings;
  task: TaskSettings;
  shared: AnySettings | null;
  practice: PracticeChoice;
  scorm: ScormSettings;
  external: ExternalSettings;
  rule: Rule;
  repeat: { every: '' | 'WEEK' | 'TWICE'; second: string | null; times: number | '' };
}

const defaultRule: Rule = {
  visible: true,
  required: true,
  completion: 'VIEW',
  comments: false,
  opens_at: null,
  closes_at: null,
  after: null,
};

export const startValues = (type: ItemType, section: string, item: DraftItem | null): Values => ({
  section: item?.section_id ?? section,
  title: item?.title ?? (type === 'CERTIFICATE' ? texts.types.CERTIFICATE[0] : ''),
  text: item?.text ?? '',
  url: item?.url ?? '',
  show: item?.show ?? 'PAGE',
  certificate: item?.certificate_id ?? null,
  preview: item?.preview ?? null,
  download: item?.download ?? true,
  file: item?.file ?? null,
  folder: item?.files ?? [],
  pages: item?.pages.length ? item.pages : [{ title: '', body: '' }],
  slides: type === 'SLIDES' ? startSlides(item?.slides) : [],
  chosen: item?.questions ?? [],
  face: faceOf(item),
  quiz: type === 'QUIZ' && item?.graded ? (item.graded as QuizSettings) : emptyQuiz,
  task: type === 'TASK' && item?.graded ? (item.graded as TaskSettings) : emptyTask,
  shared: isShared(type) ? startShared(type, item?.shared) : null,
  practice: { topic: item?.practice?.topic_id ?? '', level: item?.practice?.level ?? null },
  scorm: item?.scorm ?? emptyScorm,
  external: item?.external ?? emptyExternal,
  // No a todos les es posible asistir a una clase: contarla para el avance es decisión del docente
  rule: item?.rule ?? {
    ...defaultRule,
    required: type !== 'LIVE',
    completion: type === 'BOOK' ? 'READ' : 'VIEW',
  },
  repeat: { every: '', second: null, times: 8 },
});

/** Los que llevan una descripción o un mensaje, además de lo suyo. */
export const described: readonly ItemType[] = ['LINK', 'DOCUMENT', 'AUDIO', 'FOLDER', 'PRACTICE'];

export function toInput(type: ItemType, v: Values): ItemInput {
  const input: ItemInput = { section_id: v.section, type, title: v.title, rule: v.rule };
  if (type === 'LABEL' || type === 'TEXT' || described.includes(type)) input.text = v.text;
  switch (type) {
    case 'LINK':
      input.url = v.url.trim();
      input.show = v.show;
      input.preview = v.preview ?? null;
      break;
    case 'TEXT':
      input.show = v.show;
      break;
    case 'CERTIFICATE':
      input.certificate_id = v.certificate;
      break;
    case 'DOCUMENT':
    case 'AUDIO':
      if (v.file) input.file_id = v.file.id;
      if (type === 'DOCUMENT') {
        input.download = v.download;
        input.show = v.show;
      }
      break;
    case 'FOLDER':
      input.file_ids = v.folder.map((f) => f.id);
      input.download = v.download;
      break;
    case 'BOOK':
      input.pages = v.pages;
      break;
    case 'SLIDES':
      input.slides = v.slides.map((s) => ({ ...toScene(s.scene), text: s.text.trim() || null }));
      break;
    case 'ACTIVITY':
      input.question_ids = v.chosen.map((q) => q.id);
      Object.assign(input, faceOf(v.face));
      break;
    case 'QUIZ':
      input.graded = {
        ...v.quiz,
        minutes: v.quiz.minutes === '' ? null : v.quiz.minutes,
        // Lo que quedó escrito antes de cambiar cómo se rinde ya no se ve en el formulario
        question_seconds: modeOf(v.quiz) === 'FORWARD' ? v.quiz.question_seconds || null : null,
      };
      break;
    case 'TASK':
      input.graded = v.task;
      break;
    case 'PRACTICE':
      input.topic_id = v.practice.topic;
      if (v.practice.level) input.level = v.practice.level;
      break;
    case 'SCORM': {
      const { package_id, text, attempts, policy, weight } = v.scorm;
      input.scorm = {
        package_id,
        text,
        policy,
        weight,
        attempts: attempts === '' ? null : attempts,
      };
      break;
    }
    case 'EXTERNAL': {
      const { tool_id, url, text, policy, weight } = v.external;
      input.external = { tool_id, url: url.trim(), text, policy, weight };
      break;
    }
    default:
      if (isShared(type) && v.shared) input.shared = toSend(type, v.shared);
      // Con nota lo ven todos, aunque antes se haya elegido una sección
      if (type === 'FORUM' && ((v.shared as SharedSettings['FORUM']).weight ?? null) !== null)
        input.rule = { ...v.rule, groups: null };
      if (type === 'LIVE' && v.repeat.every !== '')
        input.repeat = {
          every: v.repeat.every,
          second: v.repeat.every === 'TWICE' ? v.repeat.second : null,
          times: v.repeat.times,
        };
  }
  return input;
}
