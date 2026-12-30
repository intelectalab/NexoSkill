import { useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import { categoryOptions } from '../categories';
import { TopicForm } from '../TopicForm';
import type { Bank } from '../api';
import { texts } from '../texts';
import { ACCEPT, type Settings, WITH_AI } from './sources';

const t = texts.import.upload;

export function Upload({
  bank,
  settings,
  onSettings,
  onBank,
  ai,
  onFiles,
}: {
  bank: Bank;
  settings: Settings;
  onSettings: (next: Settings) => void;
  /** Creó una categoría aquí mismo. */
  onBank: () => void;
  ai: boolean;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);
  const take = (list: FileList | null) => {
    if (list && list.length > 0) onFiles([...list]);
  };
  return (
    <div className="grid gap-5">
      {/* A dónde van las preguntas lo dice el docente, antes que nada */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1 sm:max-w-md">
          <Select
            label={t.topic}
            options={{ '': t.detect, ...categoryOptions(bank.topics) }}
            value={settings.topic}
            onChange={(e) => onSettings({ ...settings, topic: e.target.value })}
          />
        </div>
        <Button look="plain" onClick={() => setAdding(true)}>
          {texts.topics.create}
        </Button>
      </div>
      {adding && (
        <TopicForm
          bank={bank}
          topic={null}
          onSaved={(_, id) => {
            setAdding(false);
            onBank();
            onSettings({ ...settings, topic: id });
          }}
          onClose={() => setAdding(false)}
        />
      )}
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
