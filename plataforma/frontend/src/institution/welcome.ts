import type { Institution } from './api';
import { texts } from './texts';

/** Lo que recibe a quien va a ingresar: lo que escribió su institución o, si no, lo de su nivel. */
export const welcomeFor = (institution: Institution) => {
  const usual = texts.welcome[institution.level];
  return {
    title: institution.login_title ?? usual.title,
    text: institution.login_text ?? usual.text,
    inside: usual.inside,
  };
};
