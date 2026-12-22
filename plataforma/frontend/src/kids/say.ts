import { useEffect } from 'react';

/** Lee un texto con la voz del equipo. Lo nuevo calla lo anterior. No sale nada a Internet ni se graba al niño. */
export function say(text: string): void {
  if (!('speechSynthesis' in window) || text.trim() === '') return;
  window.speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'es';
  // Un poco más despacio que una persona adulta
  words.rate = 0.9;
  window.speechSynthesis.speak(words);
}

/** Lo dice al llegar. Null: todavía no hay qué decir. */
export function useSay(text: string | null): void {
  useEffect(() => {
    if (text !== null) say(text);
  }, [text]);
}
