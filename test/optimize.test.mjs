import assert from "node:assert/strict";
import test from "node:test";
import {
  expr as e,
  compile,
  simplify,
  specialize,
  variableIndices,
} from "scalar-expr";
import { workloads, verify } from "../bench/workloads.mjs";
for (const w of workloads)
  test(w.name, () => {
    verify(w);
  });
const x = e.variable(0),
  y = e.variable(1),
  z = e.variable(2);
test("compilation snapshots constants and keeps original indices", () => {
  const constants = new Map([[1, 2]]);
  const tree = e.add(x, e.mul(y, z));
  const run = compile(tree, { constants });
  constants.set(1, 4);
  assert.equal(run([1, 9, 3]), 7);
  assert.deepEqual([...variableIndices(specialize(tree, constants))], [0, 2]);
  assert.throws(() => run([1, 3]), RangeError);
  assert.equal(compile(tree)([1, 9, 3]), 28);
  assert.throws(
    () => compile(tree, { constants: new Map([[-1, 2]]) }),
    RangeError,
  );
  assert.throws(
    () => compile(tree, { constants: new Map([[1, "0"]]) }),
    TypeError,
  );
});
test("specialization preserves sharing, lazy branches and signed zero", () => {
  const shared = e.add(x, y);
  const tree = e.selectGE(z, 1, e.mul(shared, shared), e.variable(99));
  const bound = specialize(
    tree,
    new Map([
      [2, 1],
      [1, 3],
    ]),
  );
  assert.equal(bound.children[0], bound.children[1]);
  assert.equal(compile(bound)([1]), 16);
  assert.equal(
    compile(e.div(x, y), {
      constants: new Map([
        [0, -0],
        [1, 1],
      ]),
    })([]),
    -0,
  );
});
test("like products collect across intervening terms, preserving powers", () => {
  const tree = e.add(e.mul(x, y, x, 2), z, e.mul(y, x, x, 3), 4);
  const folded = simplify(tree);
  assert.equal(folded.children.length, 3);
  assert.equal(compile(folded)([2, 3, 5]), 69);
});
test("rounding-sensitive predicates retain evaluation order on either backend", () => {
  const sum = e.add(x, y, z);
  const gate = e.selectGE(sum, 1, 10, 20);
  for (const backend of ["interpreter", "js"]) {
    const constants = new Map([
      [0, 1e16],
      [2, -1e16],
    ]);
    assert.equal(compile(sum, { constants, backend })([0, 1]), 0);
    assert.equal(
      compile(gate, { constants, backend, optimize: true })([0, 1]),
      20,
    );
  }
});
test("avoid overflow or underflow from combining finite constants", () => {
  for (const c of [1e200, 1e-200]) {
    const tree = e.mul(x, c, c);
    assert.equal(
      compile(tree, { optimize: true })([1 / c]),
      compile(tree)([1 / c]),
    );
  }
});
test("algebraic rewrites require explicit opt-in on each function", () => {
  const tree = e.add(x, 1e16, -1e16);
  const exact = compile(tree);
  const optimized = compile(tree, { optimize: true });
  assert.equal(optimized([1]), 1);
  assert.equal(exact([1]), 0);
  assert.throws(() => compile(tree, { optimize: "false" }), TypeError);
});
test("grouping never forces an overflowing coefficient into a finite sum", () => {
  const term = e.mul(x, 1e308);
  const tree = e.add(term, term);
  assert.equal(
    compile(tree, { optimize: true })([1e-308]),
    compile(tree)([1e-308]),
  );
});
test("exact shares independent subtrees and respects order, signed zero and lazy branches", () => {
  let reads = 0;
  const inputs = {
    get 0() {
      reads++;
      return 3;
    },
  };
  const fn = compile(e.add(e.sin(x), e.sin(e.variable(0, "other"))), {
    optimize: "exact",
  });
  assert.equal(fn(inputs), 2 * Math.sin(3));
  assert.equal(reads, 1);
  for (const backend of ["js", "interpreter"]) {
    const run = (tree) => compile(tree, { backend, optimize: "exact" });
    assert.equal(run(e.add(x, 1e16, -1e16))([1]), 0);
    assert.equal(run(e.selectGE(x, 1, x, y))([1]), 1);
    assert.equal(run(e.sub(e.div(x, -0), e.div(x, 0)))([1]), -Infinity);
    assert.equal(run(e.sub(e.add(1, 2, x), e.add(2, 2, x)))([7]), -1);
  }
});
test("like-term collection can be disabled independently", () => {
  const f = e.add(e.mul(1e16, x), y, e.mul(-1e16, x));
  assert.equal(compile(simplify(f, { collectTerms: false }))([1, 1]), 0);
  assert.equal(compile(simplify(f))([1, 1]), 1);
});
