import { type FileInfo, files, scanned } from '../files';
import { ApiError, asApiError } from '../http';
import { checked, emptyScorm, isPackage, scorm } from '../scorm/api';
import { courses, type Draft } from './api';
import { kindOf } from './share';
import { texts } from './texts';

/** Sube un archivo del curso y espera a que el antivirus lo revise. Si no sirve, dice por qué. */
export async function send(
  file: File,
): Promise<{ file: FileInfo; kind: 'document' | 'audio' } | { problem: string }> {
  const kind = kindOf(file);
  if (kind === null)
    return { problem: isPackage(file) ? texts.share.noPackages : texts.share.noVideos };
  try {
    const stored = await files.upload(file, kind);
    const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
    return status === 'INFECTED' ? { problem: texts.item.infected } : { file: stored, kind };
  } catch (e) {
    const error = asApiError(e);
    return { problem: error.fields.file ?? error.message };
  }
}

/** Un .zip soltado en una sección: si es un paquete SCORM, queda agregado con lo de siempre. */
export async function addPackage(course: string, section: string, file: File): Promise<Draft> {
  const found = await checked(course, await scorm.upload(course, file, () => undefined));
  if (found.status === 'REJECTED') throw new ApiError(422, 'REJECTED', found.problem ?? '');
  return courses.addItem(course, {
    section_id: section,
    type: 'SCORM',
    title: (found.title ?? file.name.replace(/\.zip$/i, '')).slice(0, 160),
    scorm: { ...emptyScorm, package_id: found.id },
    rule: {
      visible: true,
      required: true,
      completion: 'VIEW',
      opens_at: null,
      closes_at: null,
      after: null,
    },
  });
}
