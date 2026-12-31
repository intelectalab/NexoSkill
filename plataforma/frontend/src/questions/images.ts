import { request } from '../http';
import rainWater from './samples/agua-lluvia.svg';
import cloudWater from './samples/agua-nube.svg';
import sunWater from './samples/agua-sol.svg';
import warehouse from './samples/almacen.svg';
import kitchen from './samples/cocina.svg';
import snowBefore from './samples/nevado-antes.svg';
import snowAfter from './samples/nevado-despues.svg';
import landscape from './samples/paisaje.svg';
import corridor from './samples/pasillo-humo.svg';
import yard from './samples/patio.svg';
import site from './samples/obra.svg';
import office from './samples/oficina.svg';
import person from './samples/persona.svg';
import warehousePlan from './samples/plano-almacen.svg';
import workshop from './samples/taller.svg';

export type License = 'OWN' | 'PERMISSION' | 'PUBLIC' | 'CC0' | 'CC_BY' | 'CC_BY_SA';

/** Una imagen de la biblioteca. Los dibujos de ejemplo solo traen los dos primeros datos. */
export interface Image {
  id: string;
  /** Ancho entre alto. */
  ratio: number;
  url?: string | null;
  alt?: string;
  author?: string;
  license?: License;
  source?: string;
  /** La página que explica su licencia. */
  license_url?: string;
  /** De un banco libre: a quién se debe no se cambia. */
  free?: boolean;
}
export interface LibraryImage extends Required<Image> {
  can_change: boolean;
  can_withdraw?: boolean;
}
/** Una encontrada en un banco libre, todavía sin copiar. */
export interface FreeImage {
  key: string;
  url: string;
  title: string;
  author: string;
  license: License;
  license_url: string;
  source: string;
  ratio: number;
}
export interface ImageData {
  alt: string;
  author: string;
  license: License | '';
  source: string;
}

const samples: Record<string, [url: string, alt: string]> = {
  '01': [landscape, 'Un valle con sol, montaña, nube, casa, árbol y río'],
  '02': [snowBefore, 'Un nevado con mucho hielo y un río ancho'],
  '03': [snowAfter, 'El mismo nevado con poco hielo y un río angosto'],
  '04': [kitchen, 'Una cocina con varios descuidos'],
  '05': [sunWater, 'El sol calienta el mar'],
  '06': [cloudWater, 'Una nube sobre el mar'],
  '07': [rainWater, 'Lluvia sobre la montaña'],
  '08': [corridor, 'Un pasillo con humo y un letrero de salida'],
  '09': [yard, 'Varias personas reunidas fuera del colegio'],
  '10': [person, 'Una joven pálida, con cara de cansancio'],
  '11': [warehousePlan, 'Plano de un almacén visto desde arriba'],
};

/** Escenas para «Encuentra en la imagen»: al elegir una entra a la biblioteca, y después se cambia por la foto del lugar. */
export const scenes = {
  taller: { url: workshop, alt: 'Un taller con varios descuidos' },
  almacen: { url: warehouse, alt: 'Un almacén con varios descuidos' },
  obra: { url: site, alt: 'Una obra con varios descuidos' },
  oficina: { url: office, alt: 'Una oficina con varios descuidos' },
  cocina: { url: kitchen, alt: 'Una cocina con varios descuidos' },
} as const;
const PREFIX = '00000000-0000-0000-0000-0000000000';

/** Un dibujo de ejemplo. El servidor lo reconoce por su identificador y no deja publicarlo. */
export const sampleImage = (key: keyof typeof samples): Image => ({ id: PREFIX + key, ratio: 1.6 });

export const lookOf = (image: Image): { url: string | null; alt: string } => {
  const sample = image.id.startsWith(PREFIX) ? samples[image.id.slice(PREFIX.length)] : undefined;
  return sample
    ? { url: sample[0], alt: sample[1] }
    : { url: image.url ?? null, alt: image.alt ?? '' };
};

const MAX_SIDE = 1600;

/** La achica antes de subirla: una foto de celular pesa mucho y a veces viene echada. */
export async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Una foto sigue siendo JPG; lo demás puede tener partes transparentes
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), type, 0.9));
  } catch {
    // Si el navegador no puede abrirla, decide el servidor
    return file;
  }
}

/** Un dibujo de NexoSkill, como imagen: entra una sola vez a la biblioteca. */
export async function addDrawing(code: string, name: string, url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const side = 900;
  const scale = side / Math.max(image.width || side, image.height || side);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((image.width || side) * scale);
  canvas.height = Math.round((image.height || side) * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob === null) throw new Error('No se pudo dibujar');
  return images.add(new File([blob], `${code}.png`, { type: 'image/png' }), {
    alt: name,
    author: 'NexoSkill',
    license: 'OWN',
    source: `dibujo:${code}`,
  });
}

type Data<T> = { data: T };

export const images = {
  list: (q: string, page: number, signal?: AbortSignal) =>
    request<{ data: LibraryImage[]; meta: { total: number; page: number; pages: number } }>(
      'GET',
      `/images?${new URLSearchParams({ q, page: String(page) }).toString()}`,
      signal ? { signal } : {},
    ),
  add: async (file: File, about: ImageData) => {
    const body = new FormData();
    body.set('file', await shrink(file), 'imagen');
    for (const [key, value] of Object.entries(about)) body.set(key, String(value));
    return request<Data<LibraryImage>>('POST', '/images', { body }).then(({ data }) => data);
  },
  change: (id: string, body: ImageData) =>
    request<Data<LibraryImage>>('PUT', `/images/${id}`, { body }).then(({ data }) => data),
  freeOpen: (signal?: AbortSignal) =>
    request<Data<{ open: boolean }>>('GET', '/images/free/open', signal ? { signal } : {}).then(
      ({ data }) => data.open,
    ),
  free: (q: string, page: number) =>
    request<{ data: FreeImage[]; meta: { page: number; more: boolean } }>(
      'GET',
      `/images/free?${new URLSearchParams({ q, page: String(page) }).toString()}`,
    ),
  takeFree: (key: string, alt: string) =>
    request<Data<LibraryImage>>('POST', `/images/free/${key}`, { body: { alt } }).then(
      ({ data }) => data,
    ),
  withdraw: (id: string) => request<undefined>('POST', `/images/${id}/withdrawal`),
  remove: (id: string) => request<undefined>('DELETE', `/images/${id}`),
};
