import { vanilla } from "../test-results/bench/vanilla.js";
import assert from "node:assert/strict";
import { parse } from "mathjs";
import { expr as e, compile, evaluate } from "scalar-expr";

const vars = Array.from({ length: 8 }, (_, i) => e.variable(i));
const [x, y, z] = vars;
const r = e.add(e.mul(x, x), e.mul(y, y));
export const cases = [
  ["Affine", e.add(e.mul(3, x), y), vanilla[0], "3*x+y"],
  [
    "Dot product",
    e.dot(vars, [1, 2, 3, 4, 5, 6, 7, 8]),
    vanilla[1],
    "x+y*2+z*3+d*4+f*5+g*6+h*7+i*8",
  ],
  [
    "Cubic",
    e.add(e.mul(e.sub(e.mul(e.add(x, 2), x), 3), x), 4),
    vanilla[2],
    "((x+2)*x-3)*x+4",
  ],
  [
    "Clipped score",
    e.clamp(e.add(x, e.mul(y, z)), -1, 1),
    vanilla[3],
    "min(max(x+y*z,-1),1)",
  ],
  [
    "Logistic",
    e.div(1, e.add(1, e.exp(e.neg(x)))),
    vanilla[4],
    "1/(1+exp(-x))",
  ],
  [
    "Damped wave",
    e.mul(e.exp(e.neg(e.abs(x))), e.cos(e.mul(y, z))),
    vanilla[5],
    "exp(-abs(x))*cos(y*z)",
  ],
  [
    "Compound growth",
    e.mul(y, e.pow(e.add(1, e.mul(0.01, x)), 12)),
    vanilla[6],
    "y*(1+0.01*x)^12",
  ],
  [
    "Two branches",
    e.selectGE(x, y, e.sqrt(e.sub(x, y)), e.sub(y, x)),
    vanilla[7],
    "x>=y?sqrt(x-y):y-x",
  ],
  ["Shared radius", e.div(r, e.add(1, r)), vanilla[8], "(x*x+y*y)/(1+x*x+y*y)"],
];
let seed = 523;
const inputs = Array.from({ length: 256 }, () =>
  Float64Array.from(vars, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 30 - 2;
  }),
);
const scopes = inputs.map(([x, y, z, d, f, g, h, i]) => ({
  x,
  y,
  z,
  d,
  f,
  g,
  h,
  i,
}));
export function prepare([name, tree, direct, source]) {
  const js = () => compile(tree, { backend: "js" });
  const parsed = parse(source);
  const math = () => parsed.compile();
  const methods = [
    ["direct", direct, inputs],
    ["compiled", js(), inputs],
    ["interpreter", (v) => evaluate(tree, v), inputs],
    ["mathjs", math().evaluate, scopes],
  ];
  inputs.forEach((v, i) => {
    const expected = direct(v);
    for (const [id, fn, data] of methods) {
      const actual = fn(data[i]);
      assert.ok(
        Math.abs(expected - actual) <= 1e-12 * Math.max(1, Math.abs(expected)),
        name + " " + id + " at " + i + " " + actual + " vs " + expected,
      );
    }
  });
  return { methods, js, math };
}
