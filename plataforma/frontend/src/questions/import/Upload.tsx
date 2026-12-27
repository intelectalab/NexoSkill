import { useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import type { Bank } from '../api';
import { texts } from '../texts';
import { ACCEPT, type Settings, WITH_AI } from './sources';

const t = texts.import.upload;

export function Upload({
  bank,
  settings,
  onSettings,
  ai,
  onFiles,
}: {
  bank: Bank;
  settings: Settings;
  onSettings: (next: Settings) => void;
  ai: boolean;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    if (list && list.length > 0) onFiles([...list]);
  };
  return (
    <div className="grid gap-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={`grid justify-items-center gap-2 rounded-2xl border-2 border-dashed px-5 py-10 text-center ${over ? 'border-brand bg-brand-tint' : 'border-muted'}`}
      >
        <h2 className="text-xl font-bold">{t.drop}</h2>
        <p className="text-muted">{t.limits}</p>
        {ai && <p className="text-muted">{t.withAi}</p>}
        <input
          ref={input}
          type="file"
          accept={ai ? `${ACCEPT},${WITH_AI}` : ACCEPT}
          multiple
          aria-label={t.choose}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
        <Button onClick={() => input.current?.click()}>{t.choose}</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Select
          label={t.topic}
          options={{
            '': t.detect,
            ...Object.fromEntries(bank.topics.map((x) => [x.id, `${x.unit} · ${x.title}`])),
          }}
          value={settings.topic}
          onChange={(e) => onSettings({ ...settings, topic: e.target.value })}
        />
        <Select
          label={t.level}
          options={{ '': t.later, ...Object.fromEntries(Object.entries(texts.levels)) }}
          value={settings.level}
          onChange={(e) => onSettings({ ...settings, level: e.target.value })}
        />
        <Select
          label={t.exists}
          options={t.ways}
          value={settings.repeated}
          onChange={(e) =>
            onSettings({ ...settings, repeated: e.target.value as Settings['repeated'] })
          }
        />
      </div>
      <p className="bg-soft rounded-xl px-4 py-3">{t.privacy}</p>
    </div>
  );
}
