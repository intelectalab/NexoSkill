import { download } from '../../ui/csv';
import { questions } from '../api';
import { type Image, lookOf } from '../images';
import type { AnyKind } from '../kinds/define';
import { texts } from '../texts';

const t = texts.import.template;

interface Packed {
  type: 'image';
  alt: string;
  author: string;
  license: 'OWN';
  data: string;
}

/** Chico: el archivo se pega entero en un chat, y el docente cambia el dibujo por su imagen. */
const SIDE = 200;

async function drawn(url: string): Promise<string> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const scale = SIDE / Math.max(image.width || SIDE, image.height || SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((image.width || SIDE) * scale));
  canvas.height = Math.max(1, Math.round((image.height || SIDE) * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.6).split(',')[1] ?? '';
}

/** Un audio no lo escribe nadie en un archivo de texto: esos tipos se arman en pantalla. */
export const hasTemplate = (kind: AnyKind) =>
  !Object.hasOwn(kind.sample.content as object, 'audio');

/**
 * Las instrucciones, los campos, las reglas y un ejemplo de un tipo, en un archivo que se le da a cualquier IA y que
 * también se puede traer tal cual. El ejemplo es el del editor, y los campos y reglas los dice la clase que corrige:
 * aquí no hay nada que mantener a mano.
 */
export async function kindTemplate(
  code: string,
  kind: AnyKind,
  draw: (url: string) => Promise<string> = drawn,
): Promise<string> {
  const { fields, rules } = await questions.kindRules(code);
  const files: Record<string, Packed> = {};
  const names = new Map<string, string>();
  const packed = async (value: unknown, key = ''): Promise<unknown> => {
    if (Array.isArray(value)) {
      const list: unknown[] = [];
      for (const one of value) list.push(await packed(one));
      return list;
    }
    if (typeof value !== 'object' || value === null) return value;
    if (key === 'image') {
      const image = value as Image;
      let name = names.get(image.id);
      if (name === undefined) {
        name = `imagen-${String(names.size + 1)}`;
        names.set(image.id, name);
        const { url, alt } = lookOf(image);
        const data = await draw(url ?? '');
        files[name] = { type: 'image', alt, author: 'NexoSkill', license: 'OWN', data };
      }
      return { file: name };
    }
    const out: Record<string, unknown> = {};
    for (const [name, one] of Object.entries(value)) out[name] = await packed(one, name);
    return out;
  };
  const { content, ...common } = kind.sample;
  const question = { kind: code, ...common, content: await packed(content) };
  const hasFiles = names.size > 0;
  return JSON.stringify(
    {
      format: 'nexoskill-preguntas',
      version: 1,
      instructions: [...t.how(kind.name, code), ...(hasFiles ? [t.pictures] : [])],
      fields: {
        ...t.fields,
        ...Object.fromEntries(
          Object.entries(fields).map(([name, detail]) => [`content.${name}`, detail]),
        ),
      },
      rules: [...t.rules, ...rules.map((rule) => `content.${rule}`)],
      questions: [question],
      ...(hasFiles ? { files } : {}),
    },
    null,
    2,
  );
}

export async function takeTemplate(code: string, kind: AnyKind): Promise<void> {
  download(t.file(code), await kindTemplate(code, kind), 'application/json');
}
