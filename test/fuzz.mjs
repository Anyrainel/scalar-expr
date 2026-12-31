import assert from "node:assert/strict";
import test from "node:test";
import * as fc from "fast-check";
import {
  compile,
  differentiate,
  evaluate,
  expr as e,
  simplify,
} from "scalar-expr";

const seed = Number(process.env.FC_SEED ?? 0x51ca1a);
const numRuns = process.argv.includes("--extended") ? 10000 : 1000;
const config = {
  seed,
  numRuns,
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};
const special = fc.oneof(
  fc.double(),
  fc.constantFrom(
    0,
    -0,
    Infinity,
    -Infinity,
    NaN,
    Number.MIN_VALUE,
    Number.MAX_VALUE,
    Number.EPSILON,
    2 ** 53,
    -1,
    1,
  ),
);
const op = fc.record({
  tag: fc.constantFrom(
    "add",
    "sub",
    "mul",
    "div",
    "pow",
    "abs",
    "sqrt",
    "exp",
    "log",
    "sin",
    "cos",
    "min",
    "max",
    "selectGE",
    "neg",
  ),
  i: fc.nat(31),
  j: fc.nat(31),
  k: fc.nat(31),
  pow: fc.constantFrom(-3, -1, 0, 0.5, 1, 2, 3),
});
const x = e.variable(0),
  y = e.variable(1);

function build(ops, inputs) {
  const nodes = [e.constant(0), e.constant(1), y, x];
  const values = [0, 1, inputs[1], inputs[0]];
  for (const { tag, i, j, k, pow } of ops) {
    const left = nodes.length - 1,
      right = i % nodes.length;
    const a = values[left],
      b = values[right];
    const l = nodes[left],
      r = nodes[right];
    switch (tag) {
      case "selectGE":
        nodes.push(
          e.selectGE(l, r, nodes[j % nodes.length], nodes[k % nodes.length]),
        );
        values.push(
          a >= b ? values[j % values.length] : values[k % values.length],
        );
        break;
      case "pow":
        nodes.push(e.pow(l, pow));
        values.push(a ** pow);
        break;
      case "add":
        nodes.push(e.add(l, r));
        values.push(a + b);
        break;
      case "sub":
        nodes.push(e.sub(l, r));
        values.push(a - b);
        break;
      case "mul":
        nodes.push(e.mul(l, r));
        values.push(a * b);
        break;
      case "div":
        nodes.push(e.div(l, r));
        values.push(a / b);
        break;
      case "neg":
        nodes.push(e.neg(l));
        values.push(-a);
        break;
      case "min":
      case "max":
        nodes.push(e[tag](l, r));
        values.push(Math[tag](a, b));
        break;
      default:
        nodes.push(e[tag](l));
        values.push(Math[tag](a));
    }
  }
  return [nodes.at(-1), values.at(-1)];
}

test("compiled and interpreted expressions match independent numeric operations", () => {
  fc.assert(
    fc.property(
      fc.array(op, { minLength: 1, maxLength: 14 }),
      special,
      special,
      (ops, a, b) => {
        const inputs = Float64Array.of(a, b);
        const [tree, expected] = build(ops, inputs);
        assert.equal(evaluate(tree, inputs), expected);
        assert.equal(compile(tree, { optimize: "exact" })(inputs), expected);
        assert.equal(
          compile(tree, { optimize: "exact", constants: new Map([[1, b]]) })([
            a,
          ]),
          expected,
        );
        const constants = new Map([[1, b]]);
        assert.equal(compile(tree, { constants })([a]), expected);
        constants.set(0, a);
        assert.equal(compile(tree, { constants })([]), expected);
        assert.equal(compile(tree, { backend: "js" })(inputs), expected);
      },
    ),
    config,
  );
});

const int = fc.integer({ min: -5, max: 5 });
test("polynomial factoring and derivatives match exact integer arithmetic", () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(int, fc.nat(4), fc.nat(4)), {
        minLength: 1,
        maxLength: 10,
      }),
      int,
      int,
      (terms, a, b) => {
        const product = (v, n) => Array.from({ length: n }, () => v);
        const tree = e.add(
          ...terms.map(([c, m, n]) =>
            e.mul(c, ...product(x, m), ...product(y, n)),
          ),
        );
        const exact = terms.reduce(
          (sum, [c, m, n]) => sum + c * a ** m * b ** n,
          0,
        );
        const slope = terms.reduce(
          (sum, [c, m, n]) => (m ? sum + c * m * a ** (m - 1) * b ** n : sum),
          0,
        );
        assert.ok(evaluate(simplify(tree), [a, b]) === exact);
        assert.ok(
          compile(tree, { constants: new Map([[1, b]]), optimize: true })([
            a,
          ]) === exact,
        );
        assert.ok(evaluate(differentiate(tree, 0), [a, b]) === slope);
      },
    ),
    config,
  );
});

test("smooth derivatives agree with central differences", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: -10000, max: 10000 }),
      fc.integer({ min: 1, max: 10000 }),
      fc.constantFrom("log", "exp", "sin", "cos", "sqrt"),
      (i, j, fn) => {
        const a = i / 10000,
          b = j / 10000;
        const tree = e[fn](e.div(e.add(2, e.pow(x, 2)), e.add(1, y)));
        const h = 1e-5;
        const direct = (v) => Math[fn]((2 + v * v) / (1 + b));
        const expected = (direct(a + h) - direct(a - h)) / (2 * h);
        const actual = evaluate(differentiate(tree, 0), [a, b]);
        assert.ok(
          Math.abs(actual - expected) <= 1e-7 * Math.max(1, Math.abs(expected)),
        );
      },
    ),
    config,
  );
});
