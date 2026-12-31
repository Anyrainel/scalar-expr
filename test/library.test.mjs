import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  compile,
  differentiate,
  expr as e,
  evaluate,
  isConstant,
  simplify,
  variableIndices,
} from "scalar-expr";

const x = e.variable(0, "x"),
  y = e.variable(1, "y");
const close = (a, b, eps = 1e-10) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
function compare(f, inputs) {
  const fast = compile(f, { backend: "js" });
  const slow = compile(f, { backend: "interpreter" });
  for (const values of inputs) {
    const result = evaluate(f, values);
    assert.equal(fast(Float64Array.from(values)), result);
    assert.equal(slow(values), result);
  }
}

test("numbers, vectors, clamping and empty reductions", () => {
  assert.equal(evaluate(e.add(), []), 0);
  assert.equal(evaluate(e.mul(), []), 1);
  assert.equal(evaluate(e.dot([], []), []), 0);
  const f = e.clamp(e.addScaled(e.dot([x, y], [3, 4]), y, -2), -10, 10);
  assert.equal(compile(f)([1, 2]), 7);
  assert.equal(compile(f)([6, 8]), 10);
  assert.equal(compile(f)([-10, 1]), -10);
  assert.deepEqual(
    [...variableIndices(e.selectGE(x, 2, e.sqrt(y), e.variable(5)))],
    [0, 1, 5],
  );
  assert.ok(isConstant(simplify(e.exp(e.log(2)))));
});

test("binary64 grouping, signed zero and non-finite results", () => {
  const f = e.add(1e16, e.add(-1e16, x));
  assert.equal(compile(f)([1]), 0);
  const gate = e.selectGE(f, 0.5, 10, 20);
  assert.equal(compile(simplify(gate))([1]), 20);
  assert.equal(compile(e.add(x, 1))([57 ** 6]), 34296447250);
  assert.equal(compile(e.add(x, 0.125))([1e12]), 1e12 + 0.125);
  for (const n of [-0, 0, NaN, Infinity, -Infinity])
    compare(e.constant(n), [[]]);
  for (const formula of [
    e.div(1, x),
    e.sqrt(x),
    e.log(x),
    e.pow(x, -2),
    e.neg(x),
    e.mul(0, x),
  ]) {
    compare(formula, [[-0], [0], [-1], [NaN], [Infinity], [1e200]]);
  }
});

test("shared expressions run once and branches are lazy", () => {
  const inputs = {
    get 0() {
      reads++;
      return 3;
    },
  };
  let reads = 0;
  const common = e.pow(x, 2);
  assert.equal(compile(e.add(common, common))(inputs), 18);
  assert.equal(reads, 1);
  const f = e.selectGE(x, 3, common, e.add(y, y));
  for (const backend of ["js", "interpreter", "auto"]) {
    const run = compile(f, { backend });
    assert.equal(run([3]), 9);
    assert.throws(() => run([2]), RangeError);
  }
});

test("labels are inert and malformed numeric nodes cannot enter generated source", () => {
  const hostile = e.variable(0, "x); throw Error('label'); //");
  assert.equal(compile(hostile)([8]), 8);
  for (const n of [-1, 0.1, Infinity, NaN, "0"]) {
    assert.throws(() => e.variable(n), RangeError);
    assert.throws(() => compile({ ...x, idx: n }), RangeError);
  }
  assert.throws(() => compile({ tag: "const", value: "1 + 2" }), TypeError);
  assert.throws(
    () => compile({ tag: "pow", arg: x, exponent: "foo" }),
    TypeError,
  );
  assert.throws(() => compile({ tag: "custom", arg: x }), TypeError);
  assert.throws(() => compile(x, { backend: "native" }), TypeError);
  assert.throws(() => e.dot([x], []), RangeError);
  assert.throws(() => e.pow(x, Infinity), RangeError);
  assert.throws(() => differentiate(x, -1), RangeError);
});

test("blocked dynamic code falls back unless explicitly required", () => {
  execFileSync(process.execPath, [
    "--disallow-code-generation-from-strings",
    "--input-type=module",
    "-e",
    `
 import {compile,expr} from "scalar-expr";
 import assert from "node:assert/strict";
 const f=expr.pow(expr.variable(0),2);
 assert.equal(compile(f)([3]),9);
 assert.throws(()=>compile(f,{backend:"js"}),EvalError);`,
  ]);
});

test("factoring retains powers and multiplicities", () => {
  const sum = e.add(x, y);
  for (const f of [
    e.add(e.mul(x, x), x),
    e.add(e.mul(sum, sum, x), e.mul(sum, sum, y)),
    e.add(e.mul(x, x, y), e.mul(x, y, y)),
  ]) {
    for (const v of [
      [3, 2],
      [-2, 4],
      [0.25, 0.5],
    ])
      assert.equal(compile(simplify(f))(v), evaluate(f, v));
  }
});

test("derivatives use the selected branch, including ties", () => {
  for (const [f, out] of [
    [e.abs(x), [-1, 1, 1]],
    [e.min(x, 0), [1, 1, 0]],
    [e.max(x, 0), [0, 1, 1]],
    [e.selectGE(x, 0, e.mul(2, x), 1), [0, 2, 2]],
  ]) {
    const d = compile(differentiate(f, 0));
    assert.deepEqual(
      [-1, 0, 1].map((a) => d([a])),
      out,
    );
  }
  assert.equal(compile(differentiate(e.pow(x, 0), 0))([0]), 0);
});

test("analytic derivatives agree with central differences", () => {
  const a = e.add(e.pow(x, 2), y);
  for (const f of [
    e.exp(e.sin(a)),
    e.cos(a),
    e.sqrt(a),
    e.pow(a, 1.75),
    e.log(a),
    e.div(e.add(x, y), a),
    e.mul(x, y, a),
    e.neg(a),
  ]) {
    const run = compile(f);
    for (const i of [0, 1]) {
      const d = compile(differentiate(f, i));
      for (const v of [
        [0.25, 0.8],
        [1, 2],
        [2, 3],
      ]) {
        const lo = [...v],
          hi = [...v];
        lo[i] -= 1e-5;
        hi[i] += 1e-5;
        close(d(v), (run(hi) - run(lo)) / 2e-5, 1e-7);
      }
    }
  }
});

test("seeded mixed trees agree across all three backends", () => {
  let seed = 37;
  const rand = (n) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  function tree(depth) {
    if (!depth) return [x, y, e.constant(rand(9) / 4)][rand(3)];
    const a = tree(depth - 1),
      b = tree(depth - 1);
    switch (rand(9)) {
      case 0:
        return e.add(a, b);
      case 1:
        return e.sub(a, b);
      case 2:
        return e.mul(a, b);
      case 3:
        return e.max(a, b);
      case 4:
        return e.min(a, b);
      case 5:
        return e.selectGE(a, b, x, y);
      case 6:
        return e.sin(a);
      case 7:
        return e.pow(a, 2);
      default:
        return e.div(a, e.add(1, e.abs(b)));
    }
  }
  for (let i = 0; i < 250; i++) {
    const f = tree(4),
      vs = Array.from({ length: 12 }, () => [
        rand(21) / 10 - 1,
        rand(21) / 10 - 1,
      ]);
    compare(f, vs);
    const folded = compile(simplify(f));
    for (const v of vs) close(folded(v), evaluate(f, v));
  }
});
