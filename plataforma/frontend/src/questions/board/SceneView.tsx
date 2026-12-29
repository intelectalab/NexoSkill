import { texts } from '../texts';
import type { Scene } from './draft';
import { Look, nameOf, placed, Stage } from './Stage';

/** Una lámina que solo se mira. */
export const SceneView = ({
  scene,
  wide = false,
  mini = false,
}: {
  scene: Scene;
  wide?: boolean;
  mini?: boolean;
}) => (
  <Stage
    background={scene.background}
    image={scene.image}
    things={scene.elements}
    label={texts.board.stage}
    wide={wide}
    credit={!mini}
  >
    {scene.elements.map((e, i) => (
      <div key={i} style={placed(e)} className="pointer-events-none absolute">
        <Look thing={e} />
      </div>
    ))}
  </Stage>
);

/** Lo que se dice de una lámina: las palabras que lleva y su texto. Si no hay ninguno, lo que se ve. */
export function spoken({ text, elements }: Scene & { text: string | null }): string {
  const words = elements.filter((e) => e.type === 'text').map((e) => nameOf(e));
  if (text) words.push(text);
  // Una pausa entre cosa y cosa, sin repetir el punto
  return (words.length > 0 ? words : elements.map((e) => nameOf(e)))
    .map((x) => (/[.!?…]$/.test(x.trim()) ? x.trim() : `${x.trim()}.`))
    .join(' ');
}
