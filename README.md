# scalar-expr

[![npm](https://img.shields.io/npm/v/scalar-expr)](https://www.npmjs.com/package/scalar-expr)
[![Tests](https://github.com/Anyrainel/scalar-expr/actions/workflows/test.yml/badge.svg)](https://github.com/Anyrainel/scalar-expr/actions/workflows/test.yml)

Build a numerical formula once, then run it against many input vectors. Useful for parameter sweeps, scoring functions and small optimization loops.

Zero runtime dependencies. ES modules with TypeScript declarations. Runs in modern browsers, workers and Node.js.

## A first formula

```sh
npm install scalar-expr
```

Use this when your formula depends on runtime choices, or you need its derivative. If you already know the formula and just need its value, a handwritten function is usually simpler and faster.

A sensor estimates distance from two coordinates. Apply a calibration factor and cap the reading at 100.

```js
import { expr as e, compile, differentiate } from "scalar-expr";

const x = e.variable(0, "x");
const y = e.variable(1, "y");
const gain = e.variable(2, "gain");
const distance = e.sqrt(e.add(e.pow(x, 2), e.pow(y, 2)));
const reading = e.min(e.mul(distance, gain), 100);

const read = compile(reading);
const sensitivity = compile(differentiate(reading, 2));

const inputs = Float64Array.of(3, 4, 2);
read(inputs);        // 10
sensitivity(inputs); // 5

inputs[2] = 30;
read(inputs);        // 100
sensitivity(inputs); // 0
```

Compilation costs time up front. Keep the function and reuse your input buffer. For one-off work, call `evaluate(reading, inputs)`.

## Optimize one expression

For a batch of similar calculations, bind parameters that stay fixed. Enable algebraic rewrites separately when a change in rounding is acceptable.

```js
import { compile, expr as e } from "scalar-expr";

const x = e.variable(0);
const y = e.variable(1);
const gain = e.variable(2);
const score = e.add(e.mul(gain, x), y, e.mul(2, x));
const constants = new Map([[2, 3]]);

const ordered = compile(score, { constants });
const fast = compile(score, { constants, optimize: true });

ordered([4, 1]); // 21
fast([4, 1]);    // 21
```

Both functions capture the gain at compilation. The first evaluates `3*x + y + 2*x` in order. The second collects like terms into `5*x + y`. Changing the map later has no effect. Compile again for new fixed values. Keep the original indices for the remaining inputs.

- **Default** preserves the tree's arithmetic order.
- **`constants`** substitutes indexed inputs, folds constant subtrees and removes branches with a known decision. Use this alone for rounding-sensitive calculations.
- **`optimize: "exact"`** folds constant subtrees in order and shares structurally identical calculations in generated JavaScript. It preserves the input formula's grouping and signed zeros. It cannot undo changes made by an earlier `simplify` call.
- **`optimize: true`** also simplifies products and sums, factors common terms and combines like products. This is local to the compiled function and works with either backend. You can also use it without bindings.

Algebraic optimization assumes finite, defined arithmetic. Even with finite inputs, cancellation can amplify a rounding difference. For example, `(x + 1e16) - 1e16` returns 0 at x = 1 in JavaScript, while the simplified formula returns 1. Use `optimize: "exact"` for comparisons, pruning bounds and ill-conditioned calculations. Check representative data before enabling them.

## API

`Expr` is a plain, read-only expression tree. The `expr` builders accept an `Operand` (an expression or number). Variables read a zero-based index from the input. Names are optional labels, so two variables with the same index refer to the same value.

| Builder | Meaning |
| --- | --- |
| `constant(n)`, `variable(index, name?)` | Numeric literal or indexed input |
| `add(...xs)`, `mul(...xs)` | Left-to-right sum or product. Empty inputs yield 0 or 1 |
| `sub(a,b)`, `div(a,b)`, `neg(x)` | Difference, quotient and negation |
| `pow(x,n)`, `sqrt(x)`, `abs(x)` | Fixed finite exponent, square root and absolute value |
| `exp(x)`, `log(x)`, `sin(x)`, `cos(x)` | Exponential, natural logarithm and angles in radians |
| `min(a,b)`, `max(a,b)`, `clamp(x,lo,hi)` | Bounds |
| `selectGE(a,b,yes,no)` | Evaluate only the chosen branch. Equality selects yes |
| `addScaled(x,y,k)`, `dot(xs,ys)` | x + k × y and equal-length dot product |

| Function | Result |
| --- | --- |
| `evaluate(tree, values)` | One numerical result |
| `compile(tree, options?)` | A reusable `ScalarFn` accepting `ArrayLike<number>` |
| `specialize(tree, constants)` | A tree with fixed inputs substituted in order |
| `simplify(tree, options?)` | Algebraic constant folding and factoring. Set `collectTerms: false` to skip grouping like terms. Other rewrites can still change rounding |
| `differentiate(tree, index)` | Symbolic partial derivative |
| `variableIndices(tree)` | Set of indices across all branches |
| `isConstant(tree)` | Type guard for literal nodes |

`CompileOptions.backend` accepts `"auto"` (default), `"js"` or `"interpreter"`. The JavaScript backend generates a function from fixed operators, numerical constants and indices. It reuses shared, unconditional subtrees by object identity. Auto falls back to interpretation when the host blocks dynamic code with an EvalError. Use the interpreter explicitly to avoid attempting code generation.

## Numerical contract

- Inputs are stable numeric arrays for the duration of a call. Missing indices in an evaluated branch throw a RangeError. Use a Float64Array to retain JavaScript Number precision.
- Compilation preserves the expression's operation order. Simplification is **opt-in**. Algebraic rewrites assume finite values and defined operations. Reassociation can alter rounding, signed zero and overflow. Avoid simplifying a sensitive comparison's inputs. The simplifier leaves `selectGE` predicates in their original order.
- Derivatives apply on smooth regions where the formula is defined. At boundaries, min and max follow the first operand on a tie, abs uses the positive branch at zero, and selectGE uses its inclusive branch. These conventions do not establish differentiability.
- Build trusted, acyclic expressions with the provided constructors. The library has no text parser, sandbox or limits on expression complexity.

## When does compilation pay off?

### Fixed parameters and repeated terms

Four 64-term models each bind 192 parameters. Including setup at 100,000 calls per model, optimized evaluation took **18.47 ms** in aggregate, compared with **132.46 ms** for straightforward TypeScript and **18.46 ms** for hand-tuned TypeScript. Across two runs, savings over the straightforward loops were 84.8% and 86.1%. At 100 calls, compilation still cost more than the loops.

The damped harmonics model dominated the total. In the second run, the model with distinct thresholds saved only 8.7%. The largest scaled error observed was 1.84 × 10⁻¹⁵. These results apply to the tested inputs and engine.

![Total time including optimization and compilation](https://raw.githubusercontent.com/Anyrainel/scalar-expr/v0.2.0/docs/optimization.svg)

[Inspect the models, timing distributions and errors](https://github.com/Anyrainel/scalar-expr/blob/v0.2.0/docs/OPTIMIZATION.md). Run `npm run bench:optimize` to reproduce the comparison.

### Small formulas without rewrites

In a Node 24 run across nine formulas, compiling once and calling each function 100 times saved 65.5% over walking the trees. At 10 calls, interpretation still won. Handwritten TypeScript had the lowest aggregate time at every measured count. Results depend on the workload and engine.

![Compilation and evaluation time compared with handwritten TypeScript and interpretation](https://raw.githubusercontent.com/Anyrainel/scalar-expr/v0.1.0/docs/total.svg)

[See all timings and formulas](https://github.com/Anyrainel/scalar-expr/blob/v0.1.0/docs/TOTAL.md) or [compare steady-state performance with mathjs](https://github.com/Anyrainel/scalar-expr/blob/v0.1.0/docs/BENCHMARKS.md).

## Development

[Contributing and reproducing the tests](https://github.com/Anyrainel/scalar-expr/blob/main/CONTRIBUTING.md) · [Report a bug](https://github.com/Anyrainel/scalar-expr/issues) · MIT licensed
