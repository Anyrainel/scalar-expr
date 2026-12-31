import assert from "node:assert/strict";
import { expr as e, compile } from "scalar-expr";
import { models } from "../test-results/bench/models.js";
let seed = 7341;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
const params = Float64Array.from({ length: 196 }, random);
const constants = new Map([...params.entries()].slice(4));
const vars = Array.from(params, (_, i) => e.variable(i));
const [x, y, z] = vars;
const builders = [
  (a, b, c, k) => e.mul(a, e.add(1, b), c, vars[k]),
  (a, b, c, k) => e.mul(a, e.exp(e.mul(e.neg(b), c)), e.cos(e.mul(x, k + 1))),
  (a, b, c) => e.mul(a, e.add(1, b), c, x, e.selectGE(y, 0.5, e.add(1, z), 1)),
  (a, b, c) => e.mul(a, b, e.max(0, e.sub(x, c))),
];
export const inputs = Array.from({ length: 4096 }, (_, i) => {
  const v = params.slice();
  v.set([random(), random(), random(), random()]);
  if (i < 3) v[1] = [0.5 - 2 ** -54, 0.5, 0.5 + 2 ** -53][i];
  return v;
});
export const workloads = models.map(({ name, direct, prepare }, index) => {
  const tree = e.add(
    ...Array.from({ length: 64 }, (_, i) => {
      const j = 4 + 3 * i;
      return builders[index](vars[j], vars[j + 1], vars[j + 2], i % 4);
    }),
  );
  const methods = [
    ["TS", () => direct],
    ["Tuned TS", () => prepare(params)],
    ["Compile", () => compile(tree, { backend: "js" })],
    ["Bind", () => compile(tree, { backend: "js", constants })],
    [
      "Optimize",
      () => compile(tree, { backend: "js", constants, optimize: true }),
    ],
  ];
  return { name, tree, methods };
});
export function verify({ name, methods }) {
  const functions = methods.map(([, make]) => make());
  const errors = functions.map(() => [0, 0]);
  for (const v of inputs) {
    const expected = functions[0](v);
    functions.forEach((fn, i) => {
      const actual = fn(v);
      const abs = Math.abs(expected - actual);
      const scaled = abs / Math.max(1, Math.abs(expected));
      if (i === 2 || i === 3) assert.equal(actual, expected, name);
      assert.ok(
        scaled <= 1e-12,
        name + " " + methods[i][0] + " " + actual + " vs " + expected,
      );
      errors[i][0] = Math.max(errors[i][0], abs);
      errors[i][1] = Math.max(errors[i][1], scaled);
    });
  }
  return errors;
}
