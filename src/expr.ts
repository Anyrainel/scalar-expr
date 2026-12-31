/** A scalar formula. Variable identity is its zero-based index. */
export type Expr =
  | { readonly tag: "const"; readonly value: number }
  | { readonly tag: "var"; readonly idx: number; readonly name: string }
  | { readonly tag: "add" | "mul"; readonly children: readonly Expr[] }
  | { readonly tag: "div" | "min" | "max"; readonly a: Expr; readonly b: Expr }
  | {
      readonly tag: "selectGE";
      readonly a: Expr;
      readonly b: Expr;
      readonly yes: Expr;
      readonly no: Expr;
    }
  | {
      readonly tag: "abs" | "sqrt" | "exp" | "log" | "sin" | "cos";
      readonly arg: Expr;
    }
  | { readonly tag: "pow"; readonly arg: Expr; readonly exponent: number };

/** Builders accept numeric literals anywhere an expression is expected. */
export type Operand = Expr | number;

export function checkIndex(i: number) {
  if (!Number.isSafeInteger(i) || i < 0 || i >= Number.MAX_SAFE_INTEGER)
    throw new RangeError("Expected a nonnegative variable index");
}

function constant(value: number): Expr {
  if (typeof value !== "number")
    throw new TypeError("Expected a numeric constant");
  return { tag: "const", value };
}
function variable(idx: number, name?: string): Expr {
  checkIndex(idx);
  return { tag: "var", idx, name: name ?? `x${idx}` };
}
function node(x: Operand): Expr {
  return typeof x === "number" ? constant(x) : x;
}

function combine(tag: "add" | "mul", args: Operand[]): Expr {
  if (!args.length) return constant(tag === "add" ? 0 : 1);
  const first = node(args[0]!);
  if (args.length === 1) return first;

  const children = first.tag === tag ? [...first.children] : [first];
  for (let i = 1; i < args.length; i++) children.push(node(args[i]!));
  return { tag, children };
}
function unary(tag: "abs" | "sqrt" | "exp" | "log" | "sin" | "cos") {
  return (arg: Operand): Expr => ({ tag, arg: node(arg) });
}
function binary(tag: "div" | "min" | "max") {
  return (a: Operand, b: Operand): Expr => ({ tag, a: node(a), b: node(b) });
}
function add(...args: Operand[]) {
  return combine("add", args);
}
function mul(...args: Operand[]) {
  return combine("mul", args);
}
function neg(a: Operand) {
  return mul(-1, a);
}
const min = binary("min"),
  max = binary("max");

/** Pure builders for arithmetic, elementary functions and piecewise formulas. */
export const expr = {
  constant,
  variable,
  add,
  mul,
  neg,
  min,
  max,
  sub: (a: Operand, b: Operand) => add(a, neg(b)),
  div: binary("div"),
  abs: unary("abs"),
  sqrt: unary("sqrt"),
  exp: unary("exp"),
  log: unary("log"),
  sin: unary("sin"),
  cos: unary("cos"),
  /** Raise a base to a fixed real exponent. */
  pow(arg: Operand, exponent: number): Expr {
    if (!Number.isFinite(exponent))
      throw new RangeError("Expected a finite exponent");
    return { tag: "pow", arg: node(arg), exponent };
  },
  /** Evaluate only the selected branch. Equality chooses yes. */
  selectGE(a: Operand, b: Operand, yes: Operand, no: Operand): Expr {
    return {
      tag: "selectGE",
      a: node(a),
      b: node(b),
      yes: node(yes),
      no: node(no),
    };
  },
  clamp: (x: Operand, lo: Operand, hi: Operand) => min(max(x, lo), hi),
  addScaled: (base: Operand, delta: Operand, scale: number) =>
    add(base, mul(delta, scale)),
  dot(a: readonly Operand[], b: readonly Operand[]) {
    if (a.length !== b.length)
      throw new RangeError("Dot product lengths differ");
    return add(...a.map((x, i) => mul(x, b[i]!)));
  },
} as const;

export function isConstant(e: Expr): e is Extract<Expr, { tag: "const" }> {
  return e.tag === "const";
}

/** Unique indices from the predicate and both branches, in traversal order. */
export function variableIndices(e: Expr): Set<number> {
  const indices = new Set<number>();
  const seen = new Set<Expr>();
  function walk(n: Expr) {
    if (seen.has(n)) return;
    seen.add(n);
    switch (n.tag) {
      case "const":
        break;
      case "var":
        checkIndex(n.idx);
        indices.add(n.idx);
        break;
      case "add":
      case "mul":
        for (const c of n.children) walk(c);
        break;
      case "div":
      case "min":
      case "max":
        walk(n.a);
        walk(n.b);
        break;
      case "selectGE":
        walk(n.a);
        walk(n.b);
        walk(n.yes);
        walk(n.no);
        break;
      default:
        walk(n.arg);
    }
  }
  walk(e);
  return indices;
}
