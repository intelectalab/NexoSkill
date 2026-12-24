/** Una fila de pestañas, con la elegida subrayada. En el teléfono se desliza en vez de ocupar cuatro renglones. */
export const tabRow =
  'border-line -mx-4 flex gap-x-5 overflow-x-auto overflow-y-hidden border-b px-4 [scrollbar-width:thin] sm:mx-0 sm:flex-wrap sm:px-0';

export const tabLook = (on: boolean) =>
  `min-h-12 shrink-0 border-b-4 whitespace-nowrap ${
    on
      ? 'border-brand-ink text-brand-ink font-bold'
      : 'text-muted hover:border-line hover:text-ink border-transparent font-semibold'
  }`;
