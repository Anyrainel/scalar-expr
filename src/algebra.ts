import { checkIndex, type Expr, expr } from "./expr.js";

function exprKey(e: Expr): string {
  switch (e.tag) {
    case "const":
      return Object.is(e.value, -0) ? "C-0" : `C${e.value}`;
    case "var":
      return `V${e.idx}`;
    case "pow":
      return `pow(${exprKey(e.arg)},${e.exponent})`;
    case "abs":
    case "sqrt":
    case "exp":
    case "log":
    case "sin":
    case "cos":
      return `${e.tag}(${exprKey(e.arg)})`;
    case "selectGE":
      return `ge(${exprKey(e.a)},${exprKey(e.b)},${exprKey(e.yes)},${exprKey(e.no)})`;
    case "add":
      return `(${e.children.map(exprKey).join("+")})`;
    case "mul":
      return `(${e.children.map(exprKey).join("*")})`;
    case "div":
      return `(${exprKey(e.a)}/${exprKey(e.b)})`;
    case "min":
      return `min(${exprKey(e.a)},${exprKey(e.b)})`;
    case "max":
      return `max(${exprKey(e.a)},${exprKey(e.b)})`;
  }
}

function collectTerms(children: Expr[]): Expr[] | null {
  const groups = new Map<
    string,
    { index: number; factors: Expr[]; coefficient: number }
  >();
  const result: Expr[] = [];
  for (const term of children) {
    if (term.tag === "const") {
      result.push(term);
      continue;
    }
    const factors: Expr[] = [];
    let coefficient = 1;
    for (const factor of term.tag === "mul" ? term.children : [term]) {
      if (factor.tag === "const") coefficient *= factor.value;
      else factors.push(factor);
    }
    if (!Number.isFinite(coefficient) || coefficient === 0) return null;
    const key = factors.map(exprKey).sort().join("*");
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { index: result.length, factors, coefficient });
      result.push(term);
    } else {
      const sum = group.coefficient + coefficient;
      if (!Number.isFinite(sum)) return null;
      group.coefficient = sum;
    }
  }
  if (result.length === children.length) return children;
  for (const { index, factors, coefficient } of groups.values()) {
    result[index] =
      coefficient === 0
        ? expr.constant(0)
        : coefficient === 1
          ? expr.mul(...factors)
          : expr.mul(...factors, coefficient);
  }
  return result.filter((t) => t.tag !== "const" || t.value !== 0);
}

function factorCommon(
  children: Expr[],
  reduce: (e: Expr) => Expr,
): Expr | null {
  if (children.some((child) => child.tag === "const")) return null;

  const terms: { factors: Map<string, Expr>; constFactor: number }[] = [];
  for (const child of children) {
    const factors = new Map<string, Expr>();
    let constFactor = 1;
    if (child.tag === "mul") {
      for (const f of child.children) {
        if (f.tag === "const") {
          constFactor *= f.value;
        } else {
          const k = exprKey(f);

          let occurrence = 1;
          let key = k;
          while (factors.has(key)) key = `${k}#${++occurrence}`;
          factors.set(key, f);
        }
      }
    } else {
      factors.set(exprKey(child), child);
    }
    terms.push({ factors, constFactor });
  }

  if (terms.length < 2) return null;

  const firstKeys = terms[0]!.factors;
  const commonKeys: string[] = [];
  for (const k of firstKeys.keys()) {
    if (terms.every((t) => t.factors.has(k))) {
      commonKeys.push(k);
    }
  }

  if (commonKeys.length === 0) return null;

  const commonExprs: Expr[] = commonKeys.map((k) => firstKeys.get(k)!);
  const remainders: Expr[] = [];
  for (const term of terms) {
    const remaining: Expr[] = [];
    if (term.constFactor !== 1) remaining.push(expr.constant(term.constFactor));
    for (const [k, expr] of term.factors) {
      if (!commonKeys.includes(k)) {
        remaining.push(expr);
      }
    }
    if (remaining.length === 0) {
      remainders.push(expr.constant(1));
    } else if (remaining.length === 1) {
      remainders.push(remaining[0]!);
    } else {
      remainders.push({ tag: "mul", children: remaining });
    }
  }

  const sum =
    remainders.length === 1
      ? remainders[0]!
      : { tag: "add" as const, children: remainders };
  return reduce(expr.mul(...commonExprs, sum));
}

/** Algebraic rewrites for finite inputs on the formula's domain.
 * Reassociation can change rounding. Compilation never invokes this implicitly.
 */
export function simplify(e: Expr, options?: { collectTerms?: boolean }): Expr {
  return options?.collectTerms === false ? factorOnly(e) : full(e);
}
const factorOnly = makeSimplifier(false);
const full = makeSimplifier(true);
function makeSimplifier(collect: boolean) {
  return function simplify(e: Expr): Expr {
    switch (e.tag) {
      case "const":
      case "var":
        return e;

      case "pow": {
        const arg = simplify(e.arg);
        if (e.exponent === 0) return expr.constant(1);
        if (e.exponent === 1) return arg;
        return arg.tag === "const"
          ? expr.constant(arg.value ** e.exponent)
          : expr.pow(arg, e.exponent);
      }
      case "abs":
      case "sqrt":
      case "exp":
      case "log":
      case "sin":
      case "cos": {
        const arg = simplify(e.arg);
        return arg.tag === "const"
          ? expr.constant(Math[e.tag](arg.value))
          : expr[e.tag](arg);
      }
      case "selectGE":
        if (e.a.tag === "const" && e.b.tag === "const")
          return simplify(e.a.value >= e.b.value ? e.yes : e.no);
        return expr.selectGE(e.a, e.b, simplify(e.yes), simplify(e.no));
      case "add": {
        const simplified = e.children.map(simplify);

        const flat: Expr[] = [];
        let constSum = 0;
        for (const c of simplified) {
          if (c.tag === "const") {
            constSum += c.value;
            if (!Number.isFinite(constSum)) return e;
          } else if (c.tag === "add") {
            flat.push(...c.children);
          } else {
            flat.push(c);
          }
        }
        if (constSum !== 0) flat.push(expr.constant(constSum));
        if (flat.length === 0) return expr.constant(0);
        if (flat.length === 1) return flat[0]!;

        const collected = collect ? collectTerms(flat) : flat;
        if (!collected) return e;
        if (!collected.length) return expr.constant(0);
        if (collected.length === 1) return collected[0]!;
        const factored = factorCommon(collected, simplify);
        if (factored) return factored;

        return { tag: "add", children: collected };
      }

      case "mul": {
        const simplified = e.children.map(simplify);
        const flat: Expr[] = [];
        let constProd = 1;
        for (const c of simplified) {
          if (c.tag === "const") {
            if (c.value === 0) return expr.constant(0);
            const next = constProd * c.value;
            if (!Number.isFinite(next) || next === 0) return e;
            constProd = next;
          } else if (c.tag === "mul") {
            flat.push(...c.children);
          } else {
            flat.push(c);
          }
        }
        if (constProd !== 1) flat.push(expr.constant(constProd));
        if (flat.length === 0) return expr.constant(constProd);
        if (flat.length === 1) return flat[0]!;
        return { tag: "mul", children: flat };
      }

      case "div": {
        const a = simplify(e.a);
        const b = simplify(e.b);
        if (a.tag === "const" && b.tag === "const") {
          return expr.constant(a.value / b.value);
        }

        if (a.tag === "const" && a.value === 0) return expr.constant(0);

        if (b.tag === "const" && b.value === 1) return a;
        return { tag: "div", a, b };
      }

      case "min": {
        const a = simplify(e.a);
        const b = simplify(e.b);
        if (a.tag === "const" && b.tag === "const") {
          return expr.constant(Math.min(a.value, b.value));
        }
        return { tag: "min", a, b };
      }

      case "max": {
        const a = simplify(e.a);
        const b = simplify(e.b);
        if (a.tag === "const" && b.tag === "const") {
          return expr.constant(Math.max(a.value, b.value));
        }
        return { tag: "max", a, b };
      }
    }
  };
}

/**
 * Symbolic differentiation of an expression with respect to variable `varIdx`.
 * Use the active branch away from discontinuities. At ties, choose
 * the first operand of min/max and the inclusive branch of selectGE.
 */
export function differentiate(e: Expr, varIdx: number): Expr {
  checkIndex(varIdx);
  return derivative(e, varIdx);
}
function derivative(e: Expr, varIdx: number): Expr {
  switch (e.tag) {
    case "const":
      return expr.constant(0);
    case "var":
      return expr.constant(e.idx === varIdx ? 1 : 0);

    case "add":
      return simplify(
        expr.add(...e.children.map((c) => derivative(c, varIdx))),
      );

    case "mul": {
      const n = e.children.length;
      const terms: Expr[] = [];
      for (let i = 0; i < n; i++) {
        const di = derivative(e.children[i]!, varIdx);
        const diSimp = simplify(di);

        if (diSimp.tag === "const" && diSimp.value === 0) continue;
        const others = e.children.filter((_, j) => j !== i);
        terms.push(expr.mul(diSimp, ...others));
      }
      if (terms.length === 0) return expr.constant(0);
      return simplify(expr.add(...terms));
    }

    case "div": {
      const da = derivative(e.a, varIdx);
      const db = derivative(e.b, varIdx);
      const dbSimp = simplify(db);

      if (dbSimp.tag === "const" && dbSimp.value === 0) {
        return simplify(expr.div(da, e.b));
      }
      return simplify(
        expr.div(
          expr.add(expr.mul(da, e.b), expr.mul(expr.constant(-1), e.a, db)),
          expr.mul(e.b, e.b),
        ),
      );
    }

    case "pow": {
      if (e.exponent === 0) return expr.constant(0);
      return simplify(
        expr.mul(
          e.exponent,
          expr.pow(e.arg, e.exponent - 1),
          derivative(e.arg, varIdx),
        ),
      );
    }
    case "abs": {
      const d = derivative(e.arg, varIdx);
      return expr.selectGE(e.arg, 0, d, expr.neg(d));
    }
    case "sqrt":
      return simplify(expr.div(derivative(e.arg, varIdx), expr.mul(2, e)));
    case "exp":
      return simplify(expr.mul(e, derivative(e.arg, varIdx)));
    case "log":
      return simplify(expr.div(derivative(e.arg, varIdx), e.arg));
    case "sin":
      return simplify(expr.mul(expr.cos(e.arg), derivative(e.arg, varIdx)));
    case "cos":
      return simplify(expr.mul(-1, expr.sin(e.arg), derivative(e.arg, varIdx)));
    case "selectGE":
      return expr.selectGE(
        e.a,
        e.b,
        derivative(e.yes, varIdx),
        derivative(e.no, varIdx),
      );
    case "min":
    case "max":
      return expr.selectGE(
        e.tag === "max" ? e.a : e.b,
        e.tag === "max" ? e.b : e.a,
        derivative(e.a, varIdx),
        derivative(e.b, varIdx),
      );
  }
}
