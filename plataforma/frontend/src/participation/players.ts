import type { VideoSource } from './api';

/** Lo mismo para todos los sitios: la pantalla no sabe de quién es el reproductor. */
export interface Control {
  play: () => void;
  pause: () => void;
  seek: (second: number) => void;
  destroy: () => void;
}
export interface Events {
  onReady: (duration: number) => void;
  onTime: (second: number) => void;
  onEnd: () => void;
  onError: () => void;
}

/** Reconoce un enlace para verlo mientras se arma. Al guardar, quien decide es el servidor. */
export function readSource(text: string): VideoSource | null {
  const found = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(text)?.[1] ?? text.trim();
  let url: URL;
  try {
    url = new URL(found.replaceAll('&amp;', '&'), 'https://x.invalid');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  const source = (provider: VideoSource['provider'], ref: string, rest: object = {}) => ({
    provider,
    ref,
    library: null,
    hash: null,
    ...rest,
  });
  if (/^(music\.)?youtube(-nocookie)?\.com$|^youtu\.be$/.test(host)) {
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : (/^\/(?:embed|shorts|live|v)\/([^/]+)/.exec(url.pathname)?.[1] ??
          url.searchParams.get('v'));
    return id && /^[\w-]{11}$/.test(id) ? source('YOUTUBE', id) : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const [, id, hash] = /\/(\d{6,15})(?:\/([0-9a-f]{6,40}))?\/?$/.exec(url.pathname) ?? [];
    return id ? source('VIMEO', id, { hash: hash ?? url.searchParams.get('h') }) : null;
  }
  if (host === 'iframe.mediadelivery.net' || host === 'player.mediadelivery.net') {
    const [, library, id] =
      /^\/(?:embed|play)\/(\d+)\/([0-9a-f-]{36})\/?$/.exec(url.pathname) ?? [];
    return id ? source('BUNNY', id, { library }) : null;
  }
  return /\.(mp4|webm)$/i.test(url.pathname) ? source('FILE', url.href) : null;
}

const loaded = new Map<string, Promise<void>>();

/** El programa oficial de cada sitio. Se pide recién cuando la persona toca «Ver el video». */
function script(src: string): Promise<void> {
  const known = loaded.get(src);
  if (known) return known;
  const loading = new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src;
    tag.onload = () => resolve();
    tag.onerror = () => {
      loaded.delete(src);
      tag.remove();
      reject(new Error(src));
    };
    document.head.append(tag);
  });
  loaded.set(src, loading);
  return loading;
}

interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (second: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}
interface VimeoPlayer {
  on: (event: string, listener: (data: { seconds: number }) => void) => void;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  setCurrentTime: (second: number) => Promise<number>;
  getDuration: () => Promise<number>;
  destroy: () => Promise<void>;
}
interface BunnyPlayer {
  on: (event: string, listener: (data?: { seconds: number }) => void) => void;
  play: () => void;
  pause: () => void;
  setCurrentTime: (second: number) => void;
  getDuration: (use: (seconds: number) => void) => void;
}
declare global {
  interface Window {
    YT?: {
      ready: (run: () => void) => void;
      Player: new (host: HTMLElement, options: object) => YouTubePlayer;
    };
    Vimeo?: { Player: new (host: HTMLElement, options: object) => VimeoPlayer };
    playerjs?: { Player: new (frame: HTMLIFrameElement) => BunnyPlayer };
  }
}

const ENDED = 0;
const ignore = () => undefined;

/** Pone el reproductor dentro de `host`. `title` es lo que oye quien usa un lector de pantalla. */
export async function mount(
  host: HTMLElement,
  source: VideoSource,
  title: string,
  events: Events,
  /** Subtítulos en WebVTT, solo para un archivo: los demás los llevan en su sitio. */
  captions: string | null = null,
): Promise<Control> {
  const place = document.createElement('div');
  host.replaceChildren(place);

  switch (source.provider) {
    case 'YOUTUBE': {
      await script('https://www.youtube.com/iframe_api');
      const api = window.YT;
      if (!api) throw new Error('YouTube');
      await new Promise<void>((resolve) => api.ready(resolve));
      let timer = 0;
      const player = new api.Player(place, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        videoId: source.ref,
        playerVars: { rel: 0, playsinline: 1, origin: window.location.origin },
        events: {
          onReady: () => {
            host.querySelector('iframe')?.setAttribute('title', title);
            events.onReady(player.getDuration());
            // YouTube no avisa el avance: se le pregunta
            timer = window.setInterval(() => events.onTime(player.getCurrentTime()), 250);
          },
          onStateChange: ({ data }: { data: number }) => {
            if (data === ENDED) events.onEnd();
          },
          onError: events.onError,
        },
      });
      return {
        play: () => player.playVideo(),
        pause: () => player.pauseVideo(),
        seek: (second) => player.seekTo(second, true),
        destroy: () => {
          window.clearInterval(timer);
          player.destroy();
        },
      };
    }
    case 'VIMEO': {
      await script('https://player.vimeo.com/api/player.js');
      if (!window.Vimeo) throw new Error('Vimeo');
      const player = new window.Vimeo.Player(place, {
        url: `https://vimeo.com/${source.ref}${source.hash ? `/${source.hash}` : ''}`,
        dnt: true,
        title: false,
      });
      player.on('timeupdate', ({ seconds }) => events.onTime(seconds));
      player.on('ended', events.onEnd);
      player.getDuration().then((duration) => {
        host.querySelector('iframe')?.setAttribute('title', title);
        events.onReady(duration);
      }, events.onError);
      return {
        play: () => void player.play().catch(ignore),
        pause: () => void player.pause().catch(ignore),
        seek: (second) => void player.setCurrentTime(second).catch(ignore),
        destroy: () => void player.destroy().catch(ignore),
      };
    }
    case 'BUNNY': {
      await script('https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js');
      if (!window.playerjs) throw new Error('Bunny');
      const frame = document.createElement('iframe');
      frame.src = `https://iframe.mediadelivery.net/embed/${source.library ?? ''}/${source.ref}?autoplay=false`;
      frame.title = title;
      frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
      frame.className = 'size-full';
      place.replaceWith(frame);
      const player = new window.playerjs.Player(frame);
      player.on('ready', () => player.getDuration(events.onReady));
      player.on('timeupdate', (data) => events.onTime(data?.seconds ?? 0));
      player.on('ended', events.onEnd);
      player.on('error', events.onError);
      return {
        play: () => player.play(),
        pause: () => player.pause(),
        seek: (second) => player.setCurrentTime(second),
        destroy: () => frame.remove(),
      };
    }
    case 'FILE': {
      const element = document.createElement('video');
      element.src = source.ref;
      element.controls = true;
      element.playsInline = true;
      element.className = 'size-full';
      element.setAttribute('aria-label', title);
      element.addEventListener('loadedmetadata', () => events.onReady(element.duration));
      element.addEventListener('timeupdate', () => events.onTime(element.currentTime));
      element.addEventListener('ended', events.onEnd);
      element.addEventListener('error', events.onError);
      const subtitles = captions
        ? URL.createObjectURL(new Blob([captions], { type: 'text/vtt' }))
        : null;
      if (subtitles) {
        const track = document.createElement('track');
        Object.assign(track, { kind: 'captions', srclang: 'es', label: 'Español', src: subtitles });
        track.default = true;
        element.append(track);
      }
      place.replaceWith(element);
      return {
        play: () => void element.play().catch(ignore),
        pause: () => element.pause(),
        seek: (second) => (element.currentTime = second),
        destroy: () => {
          element.remove();
          if (subtitles) URL.revokeObjectURL(subtitles);
        },
      };
    }
  }
}
