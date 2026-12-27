import { request } from '../http';
import type { Me } from '../institution/api';
import type { WorldId } from './games/worlds';

/** Las formas de entrar que sirven en un equipo del aula, y todas las del jardín. */
export type RoomWay = 'FACES' | 'CARD' | 'SECRET';
export const KID_WAYS = ['FACES', 'CARD', 'FAMILY', 'REMEMBERED', 'SECRET'] as const;
export type KidWay = (typeof KID_WAYS)[number];

/** Los seis dibujos de los que salen los secretos; los mismos que en el servidor. */
export const SECRETS = ['sun', 'fish', 'flower', 'house', 'moon', 'apple'];

/** A quién recuerda este equipo de la casa. */
export interface Remembered {
  name: string;
  drawing: string | null;
}

/** Lo que muestra un equipo autorizado. */
export interface Faces {
  name: string;
  /** Cómo se entra en este equipo, en el orden en que se ofrece. */
  ways?: RoomWay[];
  children: { name: string; drawing: string }[];
}

export interface Door {
  closes_at: string;
  devices: number;
}
export interface Classroom {
  id: string;
  name: string;
  open: Door | null;
}
export interface ClassroomDetail {
  open: Door | null;
  ways?: KidWay[];
  children: {
    id: string;
    name: string;
    drawing: string | null;
    problem: 'AUTHORIZATION' | 'SUSPENDED' | null;
    /** Sus dos dibujos secretos, en orden. */
    secret?: [string, string] | null;
    /** Cuántos equipos de su casa lo recuerdan. */
    devices?: number;
  }[];
}
export interface Code {
  link: string;
  qr: string;
  /** Seis números, para escribirlos en vez de escanear. */
  pin?: string;
  minutes: number;
  open: Door | null;
}

/** La tarjeta de un niño: su código abre su espacio en un equipo autorizado. */
export interface ChildCard {
  id: string;
  name: string;
  drawing: string | null;
  qr: string;
}

export interface RoomTask {
  id: string;
  world: WorldId;
  stop: number;
  due_on: string;
  children: number;
  /** Los nombres de quienes todavía no lo terminan. */
  missing: string[];
}
export interface RoomGameList {
  age_group: number;
  /** El día en la institución. */
  today: string;
  tasks: RoomTask[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const kids = {
  /** Null: este equipo no está autorizado, o el ingreso se cerró. */
  faces: () => request<Data<Faces | null>>('GET', '/session/classroom').then(data),
  authorize: (code: string) =>
    request<Data<Faces>>('POST', '/session/classroom', { body: { code } }).then(data),
  touch: (drawing: string, secret?: string[]) =>
    request<Data<Me>>('POST', '/session/drawing', {
      body: secret ? { drawing, secret } : { drawing },
    }).then(data),

  /** Null: ningún niño vive en este equipo. */
  remembered: () => request<Data<Remembered | null>>('GET', '/session/device').then(data),
  remember: (link: string) =>
    request<Data<Remembered>>('POST', '/session/device', { body: { link } }).then(data),
  enterHere: () => request<Data<Me>>('POST', '/session/device/enter').then(data),
  forgetHere: () => request<undefined>('DELETE', '/session/device'),

  withCard: (card: string) =>
    request<Data<Me>>('POST', '/session/card', { body: { card } }).then(data),

  cards: (id: string, signal: AbortSignal) =>
    request<Data<ChildCard[]>>('GET', `/classrooms/${id}/cards`, { signal }).then(data),
  newCard: (id: string, student: string) =>
    request<Data<ChildCard[]>>('POST', `/classrooms/${id}/cards/${student}`).then(data),
  classrooms: (signal: AbortSignal) =>
    request<Data<Classroom[]>>('GET', '/classrooms', { signal }).then(data),
  classroom: (id: string, signal: AbortSignal) =>
    request<Data<ClassroomDetail>>('GET', `/classrooms/${id}`, { signal }).then(data),
  draw: (id: string, student_id: string, drawing: string) =>
    request<Data<ClassroomDetail>>('PUT', `/classrooms/${id}/drawings`, {
      body: { student_id, drawing },
    }).then(data),
  newSecret: (id: string, student: string) =>
    request<Data<ClassroomDetail>>('POST', `/classrooms/${id}/secrets/${student}`).then(data),
  homeLink: (id: string, student: string) =>
    request<Data<{ link: string; hours: number }>>(
      'POST',
      `/classrooms/${id}/devices/${student}`,
    ).then(data),
  forgetHomes: (id: string, student: string) =>
    request<Data<ClassroomDetail>>('DELETE', `/classrooms/${id}/devices/${student}`).then(data),
  setWays: (ways: KidWay[]) =>
    request<Data<KidWay[]>>('PUT', '/institution/kid-doors', { body: { ways } }).then(data),
  open: (id: string) => request<Data<Code>>('POST', `/classrooms/${id}/door`).then(data),
  games: (id: string, signal: AbortSignal) =>
    request<Data<RoomGameList>>('GET', `/classrooms/${id}/games`, { signal }).then(data),
  assign: (id: string, body: { world: WorldId; stop: number; due_on: string }) =>
    request<Data<RoomGameList>>('POST', `/classrooms/${id}/games`, { body }).then(data),
  unassign: (id: string, task: string) =>
    request<Data<RoomGameList>>('DELETE', `/classrooms/${id}/games/${task}`).then(data),
  close: (id: string) => request<undefined>('DELETE', `/classrooms/${id}/door`),
};
