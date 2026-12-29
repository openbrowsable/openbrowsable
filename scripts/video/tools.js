// How things move.
export const SHAPE = new URLSearchParams(location.search).get('shape') ?? 'wide';
// What is laid out differently in each shape of the film.
export const by = (wide, tall, square) => ({ wide, tall, square })[SHAPE];
export const [W, H] = by([1920, 1080], [1080, 1920], [1080, 1080]);
export const seg = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
export const mix = (a, b, k) => a + (b - a) * k;
export const EASE = {
  line: x => x, in: x => x ** 3, out: x => (x >= 1 ? 1 : 1 - 2 ** (-9 * x)), both: x => (x < .5 ? 8 * x ** 4 : 1 - (2 - 2 * x) ** 4 / 2), soft: x => 1 - (1 - x) ** 3, sine: x => .5 - Math.cos(x * Math.PI) / 2,
  // past the mark, and back to it
  spring: x => (x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x) * (1 - x)),
};
export const hex = (a, b, k) => { const n = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), p = n(a), q = n(b); return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], k))).join(' ')})`; };
