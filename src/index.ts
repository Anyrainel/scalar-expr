export { differentiate, simplify } from "./algebra.js";
export {
  type Expr,
  expr,
  isConstant,
  type Operand,
  variableIndices,
} from "./expr.js";
export {
  type CompileOptions,
  compile,
  evaluate,
  type ScalarFn,
} from "./runtime.js";
