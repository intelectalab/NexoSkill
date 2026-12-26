import { ImagePlus } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { texts } from './text/texts';

const t = texts.images;
const isImage = (file: File) => /^image\/(png|jpeg|webp)$/.test(file.type);

/** Una imagen que se arrastra, se elige o se pega con Ctrl + V. */
export function DropImage({ onFile }: { onFile: (file: File) => void }) {
  const take = useRef(onFile);
  useEffect(() => {
    take.current = onFile;
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(isImage);
      if (!file) return;
      e.preventDefault();
      take.current(file);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);
  return (
    <label
      className="border-line hover:bg-soft focus-within:outline-brand-ink grid cursor-pointer justify-items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center focus-within:outline-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      <ImagePlus aria-hidden="true" className="text-brand-ink size-8" />
      <span className="font-bold">{t.drop}</span>
      <span className="text-muted">{t.dropHint}</span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label={t.pick}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
