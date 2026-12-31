import { simplify } from "./algebra.js";
import { checkIndex, expr, type Expr } from "./expr.js";

export type ScalarFn = (values: ArrayLike<number>) => number;
export interface CompileOptions {
  /** Snapshot known inputs at compile time. Unbound indices stay unchanged. */
  constants?: ReadonlyMap<number, number>;
  /** Use "exact" for order-preserving optimization or true for algebraic rewrites. */
  optimize?: boolean | "exact";
  /** Auto falls back to the interpreter if the host blocks dynamic code. */
  backend?: "auto" | "js" | "interpreter";
}

/** Evaluate the expression directly, preserving grouping and lazy branches. */
export function evaluate(e: Expr, v: ArrayLike<number>): number {
  switch (e.tag) {
    case "const":
      return e.value;
    case "var": {
      const n = v[e.idx];
      if (n === undefined)
        throw new RangeError(`Missing variable at index ${e.idx}`);
      return n;
    }
    case "add":
    case "mul": {
      const a = e.children;
      if (!a.length) return e.tag === "add" ? 0 : 1;
      let value = evaluate(a[0]!, v);
      if (e.tag === "add") {
        for (let i = 1; i < a.length; i++) value += evaluate(a[i]!, v);
      } else {
        for (let i = 1; i < a.length; i++) value *= evaluate(a[i]!, v);
      }
      return value;
    }
    case "div":
      return evaluate(e.a, v) / evaluate(e.b, v);
    case "min":
      return Math.min(evaluate(e.a, v), evaluate(e.b, v));
    case "max":
      return Math.max(evaluate(e.a, v), evaluate(e.b, v));
    case "selectGE":
      return evaluate(e.a, v) >= evaluate(e.b, v)
        ? evaluate(e.yes, v)
        : evaluate(e.no, v);
    case "pow":
      return evaluate(e.arg, v) ** e.exponent;
    case "abs":
    case "sqrt":
    case "exp":
    case "log":
    case "sin":
    case "cos":
      return Math[e.tag](evaluate(e.arg, v));
    default:
      throw new TypeError("Unknown expression tag");
  }
}

/** Substitute fixed variables and evaluate constant subtrees in their original order. */
export function specialize(
  root: Expr,
  constants: ReadonlyMap<number, number>,
): Expr {
  return prepare(root, constants, false);
}

function prepare(
  root: Expr,
  constants: ReadonlyMap<number, number>,
  share: boolean,
): Expr {
  const nodes = new Map<string, Expr>();
  const ids = new Map<Expr, number>();
  function intern(node: Expr): Expr {
    if (ids.has(node)) return node;
    const id = (child: Expr) => ids.get(child)!;
    let key: string;
    switch (node.tag) {
      case "const":
        key = "c" + literal(node.value);
        break;
      case "var":
        checkIndex(node.idx);
        key = "v" + node.idx;
        break;
      case "add":
      case "mul":
        key = node.tag + node.children.map(id).join(",");
        break;
      case "selectGE":
        key = "ge" + [node.a, node.b, node.yes, node.no].map(id).join(",");
        break;
      case "div":
      case "min":
      case "max":
        key = node.tag + id(node.a) + "," + id(node.b);
        break;
      case "pow":
        key = "pow" + id(node.arg) + "," + literal(node.exponent);
        break;
      default:
        key = node.tag + id(node.arg);
    }
    const known = nodes.get(key);
    if (known) return known;
    nodes.set(key, node);
    ids.set(node, ids.size);
    return node;
  }
  for (const [index, value] of constants) {
    checkIndex(index);
    if (typeof value !== "number")
      throw new TypeError("Expected a numeric binding");
  }
  const memo = new Map<Expr, Expr>();
  function visit(e: Expr): Expr {
    const cached = memo.get(e);
    if (cached) return cached;
    const result = share ? intern(fold(e)) : fold(e);
    memo.set(e, result);
    return result;
  }
  function fold(e: Expr): Expr {
    switch (e.tag) {
      case "const":
        return e;
      case "var":
        return constants.has(e.idx) ? expr.constant(constants.get(e.idx)!) : e;
      case "selectGE": {
        const a = visit(e.a),
          b = visit(e.b);
        if (a.tag === "const" && b.tag === "const")
          return visit(a.value >= b.value ? e.yes : e.no);
        return expr.selectGE(a, b, visit(e.yes), visit(e.no));
      }
      case "add":
      case "mul": {
        const children = e.children.map(visit);
        const firstDynamic = children.findIndex((c) => c.tag !== "const");
        if (firstDynamic === -1)
          return expr.constant(evaluate({ tag: e.tag, children }, []));
        if (firstDynamic > 1) {
          const prefix = evaluate(
            { tag: e.tag, children: children.slice(0, firstDynamic) },
            [],
          );
          const c = expr.constant(prefix);
          children.splice(0, firstDynamic, share ? intern(c) : c);
        }
        return { tag: e.tag, children };
      }
      case "div":
      case "min":
      case "max": {
        const a = visit(e.a),
          b = visit(e.b);
        const result = { ...e, a, b };
        return a.tag === "const" && b.tag === "const"
          ? expr.constant(evaluate(result, []))
          : result;
      }
      default: {
        const arg = visit(e.arg);
        const result = { ...e, arg };
        return arg.tag === "const"
          ? expr.constant(evaluate(result, []))
          : result;
      }
    }
  }
  return visit(root);
}

function literal(value: number) {
  if (typeof value !== "number")
    throw new TypeError("Expected a numeric literal");
  return Object.is(value, -0)
    ? "(-0)"
    : value < 0
      ? `(${value})`
      : String(value);
}

function repeated(root: Expr) {
  const seen = new Set<Expr>(),
    shared = new Set<Expr>();
  function visit(e: Expr) {
    if (e.tag === "const" || e.tag === "var") return;
    if (seen.has(e)) {
      shared.add(e);
      return;
    }
    seen.add(e);
    if ("children" in e) {
      for (const child of e.children) visit(child);
    } else if ("arg" in e) visit(e.arg);
    else {
      visit(e.a);
      visit(e.b);
    }
  }
  visit(root);
  return shared;
}

function source(root: Expr) {
  const shared = repeated(root),
    names = new Map<Expr, string>();
  let prelude = "";
  function emit(e: Expr, conditional = false): string {
    const known = names.get(e);
    if (known) return known;
    const text = body(e, conditional);
    if (conditional || !shared.has(e)) return text;
    const name = `t${names.size}`;
    names.set(e, name);
    prelude += `const ${name}=${text};\n`;
    return name;
  }
  function body(e: Expr, conditional: boolean): string {
    const tag = e.tag;
    switch (tag) {
      case "const":
        return literal(e.value);
      case "var": {
        const i = e.idx;
        checkIndex(i);

        return `(v[${i}]??missing(${i}))`;
      }
      case "add":
      case "mul": {
        const parts: string[] = [];
        for (const child of e.children) parts.push(emit(child, conditional));
        if (!parts.length) return tag === "add" ? "0" : "1";
        return `(${parts.join(tag === "add" ? "+" : "*")})`;
      }
      case "div":
        return `(${emit(e.a, conditional)}/${emit(e.b, conditional)})`;
      case "min":
      case "max":
        return `Math.${tag}(${emit(e.a, conditional)},${emit(e.b, conditional)})`;
      case "selectGE":
        return `(${emit(e.a, conditional)}>=${emit(e.b, conditional)}?${emit(e.yes, true)}:${emit(e.no, true)})`;
      case "pow":
        return `Math.pow(${emit(e.arg, conditional)},${literal(e.exponent)})`;
      case "abs":
      case "sqrt":
      case "exp":
      case "log":
      case "sin":
      case "cos":
        return `Math.${tag}(${emit(e.arg, conditional)})`;
      default:
        throw new TypeError("Unknown expression tag");
    }
  }
  const value = emit(root);
  return `"use strict";\n${prelude}return ${value};`;
}

function missing(i: number): never {
  throw new RangeError(`Missing variable at index ${i}`);
}

/** Compile once and reuse the resulting function with different numeric inputs. */
export function compile(
  e: Expr,
  { backend = "auto", constants, optimize = false }: CompileOptions = {},
): ScalarFn {
  if (typeof optimize !== "boolean" && optimize !== "exact")
    throw new TypeError("Invalid optimize option");
  if (optimize === "exact") e = prepare(e, constants ?? new Map(), true);
  else {
    if (constants) e = specialize(e, constants);
    if (optimize) e = simplify(e);
  }
  if (backend === "interpreter") return (values) => evaluate(e, values);
  if (backend !== "auto" && backend !== "js")
    throw new TypeError("Unknown compiler backend");
  const code = source(e);
  try {
    return new Function("missing", `return function(v){${code}}`)(
      missing,
    ) as ScalarFn;
  } catch (error) {
    if (backend === "auto" && error instanceof EvalError)
      return (values) => evaluate(e, values);
    throw error;
  }
}
