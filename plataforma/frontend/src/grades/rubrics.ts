import type { Criterion } from './api';

/** Un criterio con cuatro niveles, del que más puntos da al que menos. */
const levels = (name: string, ...labels: [string, string, string, string]): Criterion => ({
  name,
  levels: labels.map((label, i) => ({ label, points: [4, 3, 2, 0][i] ?? 0 })),
});

/** Rúbricas para empezar: se cambian como cualquier otra. */
export const exampleRubrics: { name: string; criteria: Criterion[] }[] = [
  {
    name: 'Trabajo escrito',
    criteria: [
      levels(
        'Idea principal',
        'Es clara y se sostiene de principio a fin',
        'Es clara, con algún desvío',
        'Aparece, pero cuesta encontrarla',
        'No se entiende cuál es',
      ),
      levels(
        'Argumentos y ejemplos',
        'Usa datos o ejemplos propios y los explica',
        'Usa ejemplos, sin explicarlos del todo',
        'Afirma sin ejemplos',
        'No da razones',
      ),
      levels(
        'Orden y redacción',
        'Se lee de corrido y sin errores',
        'Pocos errores que no estorban',
        'Los errores obligan a releer',
        'No se logra seguir el texto',
      ),
      levels(
        'Fuentes',
        'Cita todas y son confiables',
        'Cita casi todas',
        'Cita alguna',
        'No dice de dónde lo tomó',
      ),
    ],
  },
  {
    name: 'Exposición',
    criteria: [
      levels(
        'Dominio del tema',
        'Explica con sus palabras y responde preguntas',
        'Explica bien y duda en alguna pregunta',
        'Lee la mayor parte',
        'No conoce el tema',
      ),
      levels(
        'Claridad',
        'Todos entienden de qué trata',
        'Se entiende casi todo',
        'Varias partes quedan confusas',
        'No se entiende',
      ),
      levels(
        'Voz y mirada',
        'Se escucha bien y mira al público',
        'Se escucha bien y a ratos mira',
        'Cuesta escucharle',
        'No se le escucha',
      ),
      levels(
        'Uso del tiempo',
        'Termina en el tiempo previsto',
        'Se pasa o le falta poco',
        'Se pasa o le falta bastante',
        'No llega a exponer lo central',
      ),
    ],
  },
  {
    name: 'Informe de laboratorio',
    criteria: [
      levels(
        'Procedimiento',
        'Otra persona podría repetirlo',
        'Falta un detalle menor',
        'Faltan pasos',
        'No describe lo que hizo',
      ),
      levels(
        'Datos y cálculos',
        'Completos, con unidades y sin errores',
        'Un error menor',
        'Varios errores o sin unidades',
        'No hay datos',
      ),
      levels(
        'Conclusiones',
        'Salen de los datos y responden la pregunta',
        'Responden la pregunta en parte',
        'No se apoyan en los datos',
        'No concluye',
      ),
      levels(
        'Seguridad',
        'Cumplió todas las normas',
        'Hubo que recordarle una',
        'Hubo que recordarle varias',
        'Puso en riesgo a alguien',
      ),
    ],
  },
  {
    name: 'Trabajo en equipo',
    criteria: [
      levels(
        'Aporte de cada persona',
        'Todos hicieron su parte',
        'Casi todos aportaron',
        'Lo hicieron unos pocos',
        'Lo hizo una sola persona',
      ),
      levels(
        'Resultado',
        'Cumple todo lo pedido',
        'Le falta un detalle',
        'Le falta una parte importante',
        'No cumple lo pedido',
      ),
      levels(
        'Entrega',
        'Ordenada y completa',
        'Completa, con algo de desorden',
        'Incompleta',
        'No se puede revisar',
      ),
    ],
  },
];
