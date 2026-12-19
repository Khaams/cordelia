import type { StringNumber } from '../music/theory.ts';
/** Une couleur par corde, partout dans l'application, toujours doublée d'un numéro ou d'une position.
 * Cordes voisines : écart minimal de 13 en vision daltonienne, 29 en vision normale (delta E OKLab x100). */
export const STRING_COLORS: Readonly<Record<StringNumber, string>> = {
  1: '#ff7f5c', 2: '#5aa9ff', 3: '#ffd04a', 4: '#c07bff', 5: '#7fd957', 6: '#ff8fc7',
};
export const INK = '#17120f';
export const IVORY = '#f3e8d4';
export const GOOD = '#6fdc9a';
export const BAD = '#ff7468';
