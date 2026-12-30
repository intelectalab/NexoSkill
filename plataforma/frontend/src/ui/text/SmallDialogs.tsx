import { useContext, useState } from 'react';

import { readSource } from '../../participation/players';
import { Recorder } from '../../questions/audio';
import { Button } from '../Button';
import { Dialog } from '../Dialog';
import { Field } from '../Field';
import { toLatex } from '../formula/toLatex';
import { VisualFormula } from '../formula/VisualFormula';
import { FormulaField } from '../FormulaField';
import { Select } from '../Select';
import { TextCourse } from './place';
import type { SiteBlock, VideoBlock } from './read';
import { addressIn, hosts, readSite, siteNames, SitesContext } from './sites';
import { texts } from './texts';

const Foot = ({
  onSave,
  onClose,
  children,
}: {
  onSave: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}) => (
  <div className="flex flex-wrap gap-3">
    <Button onClick={onSave}>{texts.save}</Button>
    {children}
    <Button look="plain" onClick={onClose}>
      {texts.cancel}
    </Button>
  </div>
);

/** Enter guarda: estas ventanas no pueden ser un formulario, porque ya están dentro de uno. */
const onEnter = (save: () => void) => (e: React.KeyboardEvent) => {
  if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  save();
};

/** Graba con el micrófono y lo pone en el texto al terminar. */
export function RecordDialog({
  onDone,
  onClose,
}: {
  onDone: (audio: File) => void;
  onClose: () => void;
}) {
  const t = texts.recordings;
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5">
        <p>{t.detail}</p>
        <Recorder
          maxSeconds={600}
          again={false}
          onRecorded={(audio) => onDone(new File([audio], t.name, { type: audio.type }))}
        />
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {texts.cancel}
        </Button>
      </div>
    </Dialog>
  );
}

export function LinkDialog({
  href,
  text,
  onDone,
  onRemove,
  onClose,
}: {
  href: string | null;
  text: string;
  onDone: (href: string, text: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = texts.links;
  const parts = useContext(TextCourse);
  const isPart = href?.startsWith('curso:') ?? false;
  const [address, setAddress] = useState(isPart ? '' : (href ?? ''));
  const [part, setPart] = useState(isPart ? (href ?? '') : '');
  const [label, setLabel] = useState(text);
  const [bad, setBad] = useState(false);
  const save = () => {
    const typed = address.trim();
    const full = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(typed) ? `https://${typed}` : typed;
    const next = part || full;
    if (!part && !/^https:\/\/[^\s)]+\.[^\s)]+$/.test(full)) return setBad(true);
    onDone(next, label.trim() || (parts.find((p) => `curso:${p.id}` === part)?.title ?? next));
  };
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5" onKeyDown={onEnter(save)}>
        <Field
          label={t.address}
          hint={t.addressHint}
          type="url"
          inputMode="url"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setPart('');
          }}
          error={bad ? t.bad : undefined}
        />
        {parts.length > 0 && (
          <Select
            label={t.part}
            options={{
              '': t.choose,
              ...Object.fromEntries(parts.map((p) => [`curso:${p.id}`, p.title])),
            }}
            value={part}
            onChange={(e) => {
              setPart(e.target.value);
              setAddress('');
              setBad(false);
            }}
          />
        )}
        <Field label={t.text} value={label} onChange={(e) => setLabel(e.target.value)} />
        <Foot onSave={save} onClose={onClose}>
          {href !== null && (
            <Button look="plain" onClick={onRemove}>
              {t.remove}
            </Button>
          )}
        </Foot>
      </div>
    </Dialog>
  );
}

/** Un video, o algo de otro sitio permitido. Qué es se reconoce por lo que se pega: da igual con qué botón se abrió. */
export function OutsideDialog({
  what,
  url: saved,
  onDone,
  onClose,
}: {
  what: 'video' | 'site';
  url: string;
  onDone: (block: VideoBlock | SiteBlock) => void;
  onClose: () => void;
}) {
  const t = texts[what === 'video' ? 'videos' : 'sites'];
  const sites = useContext(SitesContext);
  const [url, setUrl] = useState(saved);
  const [bad, setBad] = useState<string | null>(null);
  const save = () => {
    const site = readSite(url);
    if (site && sites.includes(site.site)) return onDone({ type: 'site', url: site.url });
    // También sirve el código de inserción que dan esos sitios
    const found = (/<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(url)?.[1] ?? url.trim()).replaceAll(
      '&amp;',
      '&',
    );
    if (readSource(found) !== null && !/[\s\]]/.test(found) && found.startsWith('https://'))
      return onDone({ type: 'video', url: found });
    if (what === 'video') return setBad(texts.videos.bad);
    const host = addressIn(url)?.hostname.replace(/^www\./, '');
    if (site) return setBad(texts.sites.refused(siteNames[site.site]));
    const known = sites.find((one) => host !== undefined && hosts[one].test(host));
    setBad(
      known
        ? texts.sites.incomplete(siteNames[known])
        : host
          ? texts.sites.refused(host)
          : texts.sites.bad,
    );
  };
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5" onKeyDown={onEnter(save)}>
        <Field
          label={t.address}
          hint={
            what === 'video'
              ? texts.videos.hint
              : texts.sites.hint(sites.map((one) => siteNames[one]).join(', '))
          }
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setBad(null);
          }}
          error={bad ?? undefined}
        />
        <Foot onSave={save} onClose={onClose} />
      </div>
    </Dialog>
  );
}

interface FormulaProps {
  text: string;
  latex: boolean;
  variables: string[];
  onDone: (text: string, latex: boolean) => void;
  onClose: () => void;
}

/** El editor visual. Una antigua que no se puede dibujar, o si el editor no llega, se escribe como texto. */
export function FormulaDialog(props: FormulaProps) {
  const start = props.latex || props.text === '' ? props.text : toLatex(props.text);
  if (start === null) return <WrittenFormula {...props} />;
  return (
    <VisualFormula
      latex={start}
      variables={props.variables}
      onClose={props.onClose}
      onDone={(latex) => {
        props.onDone(latex, true);
        return null;
      }}
      otherwise={<WrittenFormula {...props} />}
    />
  );
}

function WrittenFormula({ text: saved, latex, onDone, onClose }: FormulaProps) {
  const t = texts.formulas;
  const [text, setText] = useState(saved);
  const save = () => {
    const clean = text.replaceAll('`', '').trim();
    if (clean) onDone(clean, latex && saved !== '');
    else onClose();
  };
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5" onKeyDown={onEnter(save)}>
        <FormulaField label={t.label} hint={t.hint} value={text} onValue={setText} />
        <Foot onSave={save} onClose={onClose} />
      </div>
    </Dialog>
  );
}
