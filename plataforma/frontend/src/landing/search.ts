import type { Door } from './api';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Encuentra aunque falten tildes o las palabras estén en otro orden. */
export function findDoors(doors: Door[], query: string): Door[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return doors.filter((door) => {
    const name = plain(door.name);
    return words.every((word) => name.includes(word));
  });
}
