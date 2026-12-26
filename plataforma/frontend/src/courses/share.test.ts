import { expect, it } from 'vitest';

import { kindOf, readShare, type ReadyFile, summaryOf } from './share';

const pdf: ReadyFile = { id: 'f1', name: 'Guía 3.pdf', kind: 'document' };
const voice: ReadyFile = { id: 'f2', name: 'grabacion.webm', kind: 'audio', recorded: true };
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const what = (text: string, files: ReadyFile[] = []) =>
  readShare(text, files).map((i) => [i.type, i.title]);

it('deduce qué es cada cosa', () => {
  expect(what('')).toEqual([]);
  expect(what('Mañana no hay clase')).toEqual([['LABEL', 'Mañana no hay clase']]);
  expect(what(YT)).toEqual([['VIDEO', 'Video de YouTube']]);
  expect(what('https://ejemplo.test/a.mp4')).toEqual([['VIDEO', 'Video']]);
  expect(what('https://www.ejemplo.test/agua')).toEqual([['LINK', 'ejemplo.test']]);
  expect(what('', [pdf, voice])).toEqual([
    ['DOCUMENT', 'Guía 3'],
    ['AUDIO', 'Grabación de voz'],
  ]);
});

it('una línea junto a una sola cosa es su título; con más, va aparte y encima', () => {
  expect(what(`El ciclo del agua: ${YT}`)).toEqual([['VIDEO', 'El ciclo del agua']]);
  expect(what('Para el lunes', [pdf])).toEqual([['DOCUMENT', 'Para el lunes']]);
  expect(what('Para el lunes', [pdf, voice])[0]).toEqual(['LABEL', 'Para el lunes']);
  const two = readShare(`Miren esto\ny luego respondan ${YT}`, []);
  expect(two.map((i) => i.type)).toEqual(['LABEL', 'VIDEO']);
  expect(two[0]?.text).toBe('Miren esto\ny luego respondan');
  const long =
    'Lean la guía con calma, subrayen lo importante y traigan sus dudas anotadas para la clase del jueves';
  expect(what(long, [pdf])[0]?.[1]).toMatch(/^.{1,57}…$/);
});

it('acepta el código de un video y no se lleva el punto de la frase', () => {
  const code = `<iframe width="560" src="https://www.youtube.com/embed/dQw4w9WgXcQ" allowfullscreen></iframe>`;
  expect(what(code)).toEqual([['VIDEO', 'Video de YouTube']]);
  expect(readShare('https://ejemplo.test/agua.', [])).toEqual([
    { type: 'LINK', title: 'ejemplo.test', url: 'https://ejemplo.test/agua' },
  ]);
  expect(readShare('(https://ejemplo.test/agua)', [])[0]?.url).toBe('https://ejemplo.test/agua');
  expect(readShare('https://ejemplo.test/Agua_(río)', [])[0]?.url).toBe(
    'https://ejemplo.test/Agua_(río)',
  );
});

it('dice qué se va a publicar, y un archivo de video no se sube', () => {
  expect(summaryOf(readShare('', [pdf, voice]))).toBe('Archivo: Guía 3 · Audio: Grabación de voz');
  expect(kindOf({ name: 'a.MP4', type: '' })).toBeNull();
  expect(kindOf({ name: 'a.m4a', type: '' })).toBe('audio');
  expect(kindOf({ name: 'a.pdf', type: 'application/pdf' })).toBe('document');
});
