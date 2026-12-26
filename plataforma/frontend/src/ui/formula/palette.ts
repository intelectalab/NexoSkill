/** Qué escribe cada botón y cómo se llama. «#@» es lo seleccionado y «#?», una casilla por llenar. */
export type Piece = [latex: string, name: string];

const matrix = (kind: string, row: string, rows: number) =>
  `\\begin{${kind}}${Array.from({ length: rows }, () => row).join('\\\\')}\\end{${kind}}`;

export const palette: Record<string, Piece[]> = {
  Básico: [
    ['\\frac{#@}{#?}', 'Fracción'],
    ['#@^{#?}', 'Potencia'],
    ['#@_{#?}', 'Subíndice'],
    ['\\sqrt{#@}', 'Raíz cuadrada'],
    ['\\sqrt[#?]{#@}', 'Raíz de otro índice'],
    ['\\left(#@\\right)', 'Paréntesis'],
    ['\\left|#@\\right|', 'Valor absoluto'],
    ['\\cdot', 'Por'],
    ['\\pm', 'Más o menos'],
    ['=', 'Igual'],
  ],
  Cálculo: [
    ['\\int #@\\,dx', 'Integral'],
    ['\\int_{#?}^{#?} #@\\,dx', 'Integral definida'],
    ['\\frac{d}{dx}#@', 'Derivada'],
    ['\\frac{\\partial #@}{\\partial #?}', 'Derivada parcial'],
    ['\\lim_{x\\to #?}#@', 'Límite'],
    ['\\sum_{n=#?}^{#?}#@', 'Sumatoria'],
    ['e^{#?}', 'e elevado a'],
    ['\\ln\\left(#@\\right)', 'Logaritmo natural'],
    ['\\operatorname{sen}\\left(#@\\right)', 'Seno'],
    ['\\cos\\left(#@\\right)', 'Coseno'],
    ['\\tan\\left(#@\\right)', 'Tangente'],
    ['\\infty', 'Infinito'],
  ],
  Griegas: [
    ['\\sigma', 'Sigma'],
    ['\\tau', 'Tau'],
    ['\\epsilon', 'Épsilon'],
    ['\\delta', 'Delta'],
    ['\\Delta', 'Delta mayúscula'],
    ['\\theta', 'Theta'],
    ['\\phi', 'Fi'],
    ['\\omega', 'Omega'],
    ['\\Omega', 'Omega mayúscula'],
    ['\\mu', 'Mu'],
    ['\\rho', 'Ro'],
    ['\\gamma', 'Gamma'],
    ['\\lambda', 'Lambda'],
    ['\\alpha', 'Alfa'],
    ['\\beta', 'Beta'],
    ['\\eta', 'Eta'],
    ['\\zeta', 'Zeta'],
    ['\\pi', 'Pi'],
  ],
  Comparar: [
    ['<', 'Menor que'],
    ['>', 'Mayor que'],
    ['\\le', 'Menor o igual que'],
    ['\\ge', 'Mayor o igual que'],
    ['\\ne', 'Distinto de'],
    ['\\approx', 'Aproximadamente igual'],
    ['\\Rightarrow', 'Entonces'],
    ['\\to', 'Tiende a'],
    ['\\in', 'Pertenece a'],
    ['\\therefore', 'Por lo tanto'],
  ],
  Matrices: [
    [matrix('bmatrix', '#?&#?', 2), 'Matriz de 2 por 2'],
    [matrix('bmatrix', '#?&#?&#?', 3), 'Matriz de 3 por 3'],
    [matrix('bmatrix', '#?', 2), 'Columna de 2'],
    [matrix('vmatrix', '#?&#?', 2), 'Determinante de 2 por 2'],
    [matrix('cases', '#?&#?', 2), 'Función por partes'],
  ],
  'Vectores y unidades': [
    ['\\vec{#@}', 'Vector'],
    ['\\hat{#@}', 'Vector unitario'],
    ['\\bar{#@}', 'Promedio'],
    ['\\dot{#@}', 'Derivada en el tiempo'],
    ['\\ddot{#@}', 'Segunda derivada en el tiempo'],
    ['\\,\\mathrm{kN}', 'kilonewton'],
    ['\\,\\mathrm{MPa}', 'megapascal'],
    ['\\,\\mathrm{m^2}', 'metro cuadrado'],
    ['^{\\circ}\\mathrm{C}', 'grado Celsius'],
    ['\\Omega', 'ohmio'],
  ],
};

/** Cómo se ve en el botón. */
export const face = (latex: string) => latex.replace(/#[@?]/g, '\\square ');
