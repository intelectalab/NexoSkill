import { initials } from '../ui/initials';
import { brandColors } from './brand';

/** El dibujo de la pestaña. Uno nuevo cada vez: algunos navegadores no miran si cambia el que ya estaba. */
export function applyIcon(href: string): void {
  document.querySelectorAll('link[rel="icon"]').forEach((old) => old.remove());
  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = href;
  document.head.append(link);
}

/** La pestaña del navegador es de la institución: su nombre y su logo o, sin logo, sus iniciales en su color. */
export function applyTab(name: string, logo: string | null, color: string): void {
  document.title = name;
  if (logo) return applyIcon(new URL(logo, location.origin).href);
  const { fill, onFill } = brandColors(color).light;
  const letters = initials(name).replace(/[^\p{L}\p{N}]/gu, '');
  applyIcon(
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${fill}"/><text x="16" y="22" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${letters.length > 1 ? '15' : '19'}" font-weight="700" fill="${onFill}">${letters}</text></svg>`,
    )}`,
  );
}
