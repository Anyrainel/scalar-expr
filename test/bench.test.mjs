import test from "node:test";
import { cases, prepare } from "../bench/cases.mjs";
for (const c of cases)
  test(c[0], () => {
    prepare(c);
  });
