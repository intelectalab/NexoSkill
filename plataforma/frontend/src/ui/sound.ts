/** Sonidos cortos hechos con el equipo: no se descarga ningún archivo. */
let audio: AudioContext | null = null;

/** Cada nota: su altura, cuándo empieza y cuánto dura. */
function play(notes: [number, number, number?][]): void {
  if (!('AudioContext' in window)) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (const [height, start, long = 0.16] of notes) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + start;
      tone.type = 'triangle';
      tone.frequency.value = height;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + long);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + long + 0.02);
    }
  } catch {
    // Sin sonido se juega igual
  }
}

export const sounds = {
  right: () =>
    play([
      [523, 0],
      [659, 0.1],
      [784, 0.2, 0.25],
    ]),
  almost: () =>
    play([
      [300, 0, 0.2],
      [250, 0.14, 0.25],
    ]),
  won: () =>
    play([
      [523, 0],
      [659, 0.12],
      [784, 0.24],
      [1047, 0.36, 0.5],
    ]),
  pop: () => play([[880, 0, 0.09]]),
};
