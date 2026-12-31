import {
  type CompileOptions,
  compile,
  type Expr,
  expr,
  type Operand,
  type ScalarFn,
} from "scalar-expr";

const args: Operand[] = [1, expr.variable(0)];
const formula: Expr = expr.add(...args);
const options: CompileOptions = { backend: "auto" };
const run: ScalarFn = compile(formula, options);
const result: number = run(new Float64Array([2]));
run([result]);
// @ts-expect-error inputs are numeric
run(["2"]);
// @ts-expect-error unknown backend
compile(formula, { backend: "remote" });
