/** Para buscar sin tildes ni mayúsculas. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Cuántas letras cambian de una palabra a otra, hasta dos. */
function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (i === a.length && i === b.length) return 0;
  const [restA, restB] = [a.slice(i), b.slice(i)];
  const swapped =
    restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2);
  return swapped ||
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1)
    ? 1
    : 2;
}

/** Cada palabra buscada está en el texto. No importan las tildes ni las mayúsculas; en las de cuatro letras o más, tampoco una letra cambiada. */
export function finds(text: string, search: string): boolean {
  const all = plain(text);
  const words = all.split(/[^\p{L}\p{N}]+/u);
  return plain(search)
    .split(/\s+/)
    .filter(Boolean)
    .every(
      (wanted) =>
        all.includes(wanted) ||
        (wanted.length >= 4 &&
          words.some((word) =>
            // Lo que se escribió puede ser solo el comienzo de la palabra
            [wanted.length - 1, wanted.length, wanted.length + 1].some(
              (n) => n <= word.length && apart(word.slice(0, n), wanted) < 2,
            ),
          )),
    );
}
