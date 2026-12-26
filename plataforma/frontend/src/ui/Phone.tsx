import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Lo de adentro, como se ve en un teléfono. Va en un marco propio porque los anchos de la hoja de estilos
 * miran la ventana: dentro de una caja angosta se vería todavía como en una computadora.
 */
export function Phone({ title, children }: { title: string; children: ReactNode }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  return (
    <iframe
      title={title}
      ref={(frame) => {
        const page = frame?.contentDocument;
        if (!page || page.body.dataset.ready) return;
        page.body.dataset.ready = '1';
        for (const sheet of document.querySelectorAll(
          'link[rel="stylesheet"], style:not([data-tiptap-style])',
        ))
          page.head.append(sheet.cloneNode(true));
        // Colores, letra y modo claro u oscuro de la institución
        for (const { name, value } of document.documentElement.attributes)
          page.documentElement.setAttribute(name, value);
        page.body.className = 'bg-page text-ink p-4';
        setBody(page.body);
      }}
      className="border-ink mx-auto h-[38rem] max-h-[70dvh] w-[375px] max-w-full rounded-[2rem] border-8"
    >
      {body && createPortal(children, body)}
    </iframe>
  );
}
