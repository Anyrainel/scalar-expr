export const vanilla: Array<(v: Float64Array) => number> = [
  (v) => 3 * v[0] + v[1],
  (v) =>
    v[0] +
    v[1] * 2 +
    v[2] * 3 +
    v[3] * 4 +
    v[4] * 5 +
    v[5] * 6 +
    v[6] * 7 +
    v[7] * 8,
  (v) => ((v[0] + 2) * v[0] - 3) * v[0] + 4,
  (v) => Math.min(Math.max(v[0] + v[1] * v[2], -1), 1),
  (v) => 1 / (1 + Math.exp(-v[0])),
  (v) => Math.exp(-Math.abs(v[0])) * Math.cos(v[1] * v[2]),
  (v) => v[1] * (1 + 0.01 * v[0]) ** 12,
  (v) => (v[0] >= v[1] ? Math.sqrt(v[0] - v[1]) : v[1] - v[0]),
  (v) => {
    const r = v[0] * v[0] + v[1] * v[1];
    return r / (1 + r);
  },
];
