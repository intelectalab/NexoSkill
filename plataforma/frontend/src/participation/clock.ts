/** 90 → «1:30»; 3661 → «1:01:01» */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const minutes = Math.floor(s / 60);
  return minutes < 60
    ? `${String(minutes)}:${pad(s % 60)}`
    : `${String(Math.floor(minutes / 60))}:${pad(minutes % 60)}:${pad(s % 60)}`;
}

/** «1:30» → 90. Un número solo son segundos. Null si no se entiende. */
export function toSeconds(value: string | number | null): number | null {
  if (value === null || typeof value === 'number') return value;
  if (!/^\d{1,5}(:[0-5]?\d){0,2}$/.test(value.trim())) return null;
  return value
    .trim()
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);
}

/** Subtítulos .srt o .vtt, siempre en WebVTT, que es lo que entiende el navegador. Null si no son subtítulos. */
export function toWebVtt(text: string): string | null {
  const clean = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!/\d\d:\d\d[.,]\d{3} --> /.test(clean)) return null;
  if (clean.startsWith('WEBVTT')) return clean;
  return `WEBVTT\n\n${clean.replace(/(\d\d:\d\d),(\d{3})/g, '$1.$2')}`;
}
