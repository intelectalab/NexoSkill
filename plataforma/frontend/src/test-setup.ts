import '@testing-library/jest-dom/vitest';

// jsdom no desplaza la página: sin esto avisa en cada cambio de dirección.
window.scrollTo = () => undefined;
