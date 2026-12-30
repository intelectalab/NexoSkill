import type { ReactNode } from 'react';

import { ChallengeRun } from '../rewards/ChallengeRun';
import { MyRewards } from '../rewards/MyRewards';
import { usePath } from '../router';
import { CourseTopics } from './CourseTopics';
import { ErrorReview, Errors } from './Errors';
import { History } from './History';
import { MyPath } from './MyPath';
import { PlaceContext, type PracticePlace } from './place';
import { Practice } from './Practice';
import { Session } from './Session';
import { TopicLevel } from './TopicLevel';

/** Una práctica, un reto o una pregunta por revisar ocupan toda la página, sin la cabecera del curso. */
export const isWhole = ([part, id]: string[]) =>
  part === 'sesion' ||
  part === 'nivel' ||
  (part === 'errores' && Boolean(id)) ||
  (part === 'retos' && id === 'intento');

/** Todo lo de practicar, en el curso o en «Mi ruta». La dirección dice qué parte. */
export function PracticePages({ place, title = '' }: { place: PracticePlace; title?: string }) {
  const [part, id, attempt] = usePath()
    .slice(place.base.length + 1)
    .split('/');
  const page = (): ReactNode => {
    if (part === 'sesion' && id) return <Session key={id} id={id} />;
    if (part === 'nivel' && id) return <TopicLevel key={id} topic={id} />;
    if (part === 'errores') return id ? <ErrorReview key={id} id={id} /> : <Errors />;
    if (part === 'retos')
      return id === 'intento' && attempt ? (
        <ChallengeRun key={attempt} id={attempt} />
      ) : (
        <MyRewards tab={id === 'insignias' ? 'badges' : 'challenges'} />
      );
    if (place.course !== null) return <CourseTopics course={place.course} />;
    if (part === 'temas') return <Practice />;
    if (part === 'historial') return <History />;
    return <MyPath title={title} />;
  };
  return <PlaceContext value={place}>{page()}</PlaceContext>;
}
