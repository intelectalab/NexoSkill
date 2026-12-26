/** De qué está hecho lo que se copió de Word: las viñetas pasan a guion, y la opción en negrita, a asterisco. */
export function fromWord(html: string): string | null {
  if (!/<(li|p)[\s>]/i.test(html)) return null;
  // Solo se lee su texto: no se muestra ni se ejecuta nada
  const page = new DOMParser().parseFromString(html, 'text/html');
  const lines: { text: string; option: boolean; strong: boolean }[] = [];
  page.querySelectorAll('li, p').forEach((node) => {
    if (node.tagName === 'P' && node.closest('li')) return;
    const option = node.tagName === 'LI' || node.className.includes('MsoList');
    const text = (node.textContent || '')
      .replace(/\s+/g, ' ')
      .replace(option ? /^\s*(?:[·•o§▪-]|[A-Za-z][.)])\s+/ : /^\s+/, '')
      .trim();
    const strong = [...node.querySelectorAll('b, strong, [style*="bold"]')]
      .filter((x) => x.parentElement?.closest('b, strong, [style*="bold"]') === null)
      .map((x) => x.textContent)
      .join('')
      .trim();
    lines.push({ text, option, strong: strong.length > text.length * 0.7 });
  });

  const out: string[] = [];
  lines.forEach((line, i) => {
    if (line.text === '') return out.push('');
    if (!line.option) {
      // Después de las opciones empieza otra pregunta
      if (lines[i - 1]?.option && !/^(ANSWER|RESPUESTA|>|=)/i.test(line.text)) out.push('');
      return out.push(line.text);
    }
    let from = i;
    while (lines[from - 1]?.option) from--;
    let to = i;
    while (lines[to + 1]?.option) to++;
    // Si todas están en negrita, no dice cuál es la correcta
    const all = lines.slice(from, to + 1).every((l) => l.strong);
    return out.push(`${line.strong && !all ? '*' : '-'} ${line.text}`);
  });
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
