import { Mic, Square, Volume2 } from 'lucide-react';
import {
  type ComponentProps,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { type FileInfo, files, scanned } from '../files';
import { asApiError } from '../http';
import { useGuest } from '../teachers/guest';
import { texts as teacherTexts } from '../teachers/texts';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { questions } from './api';
import { SAMPLE_FILE, StageContext } from './stage';
import { texts } from './texts';

const t = texts.audio;

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

/** Un audio con los controles del navegador, que ya sirven con teclado y lector de pantalla. */
export function Listen({ source, label = t.label }: { source: string | Blob; label?: string }) {
  const { renewAudio } = useContext(StageContext);
  const [url, setUrl] = useState(typeof source === 'string' ? source : null);
  const renewed = useRef(false);
  const attach = useCallback(
    (audio: HTMLAudioElement | null) => {
      if (audio === null || typeof source === 'string') return;
      const local = URL.createObjectURL(source);
      audio.src = local;
      return () => URL.revokeObjectURL(local);
    },
    [source],
  );
  return (
    <audio
      ref={attach}
      controls
      preload="metadata"
      aria-label={label}
      className="w-full"
      {...(url === null ? {} : { src: url })}
      onLoadedData={() => (renewed.current = false)}
      onError={() => {
        // El enlace venció: se pide otro, una vez
        if (renewed.current || renewAudio === null || typeof source !== 'string') return;
        renewed.current = true;
        renewAudio().then(setUrl, () => undefined);
      }}
    />
  );
}

/** El audio de una pregunta. En un ejemplo, que no trae archivo, lo lee el navegador. */
export function QuestionSound({ source }: { source: string | null }) {
  const { voice } = useContext(StageContext);
  if (source !== null) return <Listen source={source} />;
  if (!('speechSynthesis' in window)) return <p className="text-muted">{t.noVoice}</p>;
  return <ReadAloud text={voice} />;
}

/** Un botón que lee un texto con la voz del navegador. Si no tiene voz, no sale. */
export function ReadAloud({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = 'speechSynthesis' in window;
  useEffect(
    () => () => {
      if (canSpeak) window.speechSynthesis.cancel();
    },
    [canSpeak],
  );
  if (!canSpeak) return null;

  const speak = () => {
    window.speechSynthesis.cancel();
    if (speaking) {
      setSpeaking(false);
      return;
    }
    const words = new SpeechSynthesisUtterance(text);
    words.lang = 'es';
    words.onend = words.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(words);
    setSpeaking(true);
  };
  return (
    <Button look="plain" className="flex items-center gap-2 justify-self-start" onClick={speak}>
      {speaking ? (
        <Square aria-hidden="true" className="size-5" />
      ) : (
        <Volume2 aria-hidden="true" className="size-6" />
      )}
      {speaking ? t.stop : t.listen}
    </Button>
  );
}

/** Lo que dice el audio, al terminar la pregunta. */
export function Transcript({ solution }: { solution: { transcript: string } }) {
  if (!solution.transcript) return null;
  return (
    <div>
      <p className="font-semibold">{t.said}</p>
      <p className="whitespace-pre-line">{solution.transcript}</p>
    </div>
  );
}

/** Graba la voz con el micrófono. Se detiene solo al llegar al tiempo máximo. */
/** Una voz dice más de alguien que su apodo: quien entra como invitado no graba. */
export function Recorder(props: ComponentProps<typeof Tape>) {
  return useGuest() ? <p className="text-muted">{teacherTexts.guestVoice}</p> : <Tape {...props} />;
}

function Tape({
  maxSeconds,
  again,
  disabled = false,
  onStart,
  onRecorded,
}: {
  maxSeconds: number;
  /** Ya hay una grabación: esta la cambia. */
  again: boolean;
  disabled?: boolean;
  onStart?: () => void;
  onRecorded: (audio: Blob) => void;
}) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const asking = useRef(false);
  const gone = useRef(false);

  // Al salir de la página el micrófono queda libre
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const start = async () => {
    if (asking.current) return;
    setProblem(null);
    if (!('mediaDevices' in navigator) || !('MediaRecorder' in window)) {
      setProblem(t.unsupported);
      return;
    }
    asking.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem(t.noMicrophone);
      return;
    } finally {
      asking.current = false;
    }
    if (gone.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const parts: Blob[] = [];
    const tape = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 });
    const began = Date.now();
    const timer = setInterval(() => {
      const now = Math.floor((Date.now() - began) / 1000);
      setSeconds(Math.min(now, maxSeconds));
      if (now >= maxSeconds && tape.state === 'recording') tape.stop();
    }, 250);
    tape.ondataavailable = (e) => parts.push(e.data);
    tape.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      if (gone.current) return;
      setSeconds(null);
      const audio = new Blob(parts, { type: tape.mimeType });
      if (audio.size > 0) onRecorded(audio);
    };
    recorder.current = tape;
    tape.start();
    onStart?.();
    setSeconds(0);
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <Button
          look={seconds === null ? 'plain' : 'main'}
          disabled={disabled}
          className="flex items-center gap-2"
          onClick={() => {
            if (seconds === null) void start();
            else recorder.current?.stop();
          }}
        >
          {seconds === null ? (
            <Mic aria-hidden="true" className="size-6" />
          ) : (
            <Square aria-hidden="true" className="size-5" />
          )}
          {seconds !== null ? t.finish : again ? t.recordAgain : t.record}
        </Button>
        {seconds !== null && (
          <p className="text-bad flex items-center gap-2 font-semibold tabular-nums">
            <span aria-hidden="true" className="bg-bad size-3 animate-pulse rounded-full" />
            {t.recording(clock(seconds), clock(maxSeconds))}
          </p>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}

export interface AudioFile {
  id: string;
  name: string;
}

/** El docente sube el audio de la pregunta o lo graba aquí mismo. */
export function AudioField({
  value,
  onChange,
  error,
}: {
  value: AudioFile | null;
  onChange: (next: AudioFile | null) => void;
  error?: string | undefined;
}) {
  const id = useId();
  const [state, setState] = useState<'idle' | 'uploading' | 'scanning'>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  // El de un ejemplo no existe: hay que poner uno propio
  const file = value !== null && value.id !== SAMPLE_FILE ? value : null;

  const send = async (audio: File) => {
    setProblem(null);
    setUrl(null);
    setState('uploading');
    try {
      const stored: FileInfo = await files.upload(audio, 'audio', 'question');
      setState('scanning');
      if ((await scanned(stored.id)) === 'INFECTED') setProblem(t.infected);
      else onChange({ id: stored.id, name: stored.name });
    } catch (e) {
      setProblem(asApiError(e).fields.file ?? asApiError(e).message);
    }
    setState('idle');
  };
  const listen = async () => {
    setProblem(null);
    try {
      setUrl(await questions.audio(file?.id ?? ''));
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };

  const message = problem ?? error;
  return (
    <fieldset className="border-line grid gap-4 rounded-xl border p-4" aria-describedby={id}>
      <legend className="px-1 font-semibold">{t.label}</legend>
      <p id={id} className="text-muted">
        {state === 'uploading' ? t.uploading : state === 'scanning' ? t.scanning : t.hint}
      </p>
      {file && (
        <div className="grid gap-3">
          <p className="font-semibold break-words">{t.ready(file.name)}</p>
          {url === null ? (
            <Button
              look="plain"
              className="flex items-center gap-2 justify-self-start"
              onClick={() => void listen()}
            >
              <Volume2 aria-hidden="true" className="size-6" /> {t.listen}
            </Button>
          ) : (
            <Listen key={url} source={url} />
          )}
        </div>
      )}
      <Field
        label={file ? t.change : t.file}
        type="file"
        accept="audio/*,.m4a,.webm"
        disabled={state !== 'idle'}
        className="py-2.5"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (chosen) void send(chosen);
        }}
      />
      <Recorder
        maxSeconds={600}
        again={file !== null}
        disabled={state !== 'idle'}
        onRecorded={(audio) => void send(new File([audio], t.recordingName, { type: audio.type }))}
      />
      {message && (
        <p className="text-bad font-semibold" aria-invalid="true">
          {message}
        </p>
      )}
    </fieldset>
  );
}
