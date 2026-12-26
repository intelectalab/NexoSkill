import { type FileInfo, files, scanned } from '../files';
import { asApiError } from '../http';
import { kindOf } from './share';
import { texts } from './texts';

/** Sube un archivo del curso y espera a que el antivirus lo revise. Si no sirve, dice por qué. */
export async function send(
  file: File,
): Promise<{ file: FileInfo; kind: 'document' | 'audio' } | { problem: string }> {
  const kind = kindOf(file);
  if (kind === null) return { problem: texts.share.noVideos };
  try {
    const stored = await files.upload(file, kind);
    const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
    return status === 'INFECTED' ? { problem: texts.item.infected } : { file: stored, kind };
  } catch (e) {
    const error = asApiError(e);
    return { problem: error.fields.file ?? error.message };
  }
}
