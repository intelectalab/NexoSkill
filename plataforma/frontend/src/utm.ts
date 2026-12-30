/** De qué anuncio llegó quien visita la página. Se recuerda mientras navega: puede escribir después de mirar varios cursos. */
const PARTS = ['source', 'medium', 'campaign', 'content', 'term'] as const;
const KEY = 'campana';

export type Utm = Partial<Record<(typeof PARTS)[number], string>>;

export function rememberUtm(search = location.search): void {
  const query = new URLSearchParams(search);
  const found: Utm = {};
  for (const part of PARTS) {
    const value = query.get(`utm_${part}`)?.trim();
    if (value) found[part] = value.slice(0, 150);
  }
  if (Object.keys(found).length === 0) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(found));
  } catch {
    // Sin memoria en el navegador solo se pierde de dónde vino
  }
}

export function utm(): Utm {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Utm;
  } catch {
    return {};
  }
}
