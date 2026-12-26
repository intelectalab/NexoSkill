import { useState } from 'react';

import type { VideoSource } from '../../participation/api';
import { readSource } from '../../participation/players';
import { VideoFrame } from '../../participation/VideoFrame';
import { drawing } from '../../questions/board/catalog';

/** Lo que pesa más que un texto: se pide solo si el texto lo trae. */
export function Media({ video, drawn }: { video?: string; drawn?: string }) {
  if (drawn !== undefined)
    return <img src={drawing(drawn).url} alt="" className="mx-auto max-h-80 w-full" />;
  const source = readSource(video ?? '');
  return source ? <Video source={source} /> : null;
}

function Video({ source }: { source: VideoSource }) {
  const [, setReady] = useState(false);
  return (
    <VideoFrame
      source={source}
      title="Video"
      onTime={() => undefined}
      onControl={() => setReady(true)}
    />
  );
}
