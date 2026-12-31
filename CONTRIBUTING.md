# Contributing

Use Node.js 22 or 24. Run these from a clean checkout.

```sh
npm ci
npm test
npm run test:fuzz
npm run check:pack
```

The suite checks examples, numerical edge cases, type signatures and all [benchmark formulas](bench/cases.mjs). The package check installs the tarball offline in a temporary project, runs the README example and checks TypeScript resolution.

## Numerical changes

Include the smallest failing expression and input, expected result, backend and runtime version. Preserve evaluation order and lazy branches. Keep algebraic rewrites opt-in. Cover boundary conditions, including ties, domains and signed zero.

[fast-check](https://fast-check.dev/docs/introduction/getting-started/) runs 1,000 cases per property in the normal suite and 10,000 per property in the extended suite. The three oracles are independent arithmetic on generated operation sequences, exact small integer polynomials and central differences on smooth domains. Only the last uses a tolerance. These checks sample the input space and cannot prove correctness.

To replay a shrunk failure, set FC_SEED and FC_PATH from the failure output and target the failing test. For example, after building, in PowerShell:

```powershell
$env:FC_SEED = '1234'
node --test --test-name-pattern="smooth derivatives" test/fuzz.mjs
```

## Performance changes

Use `npm run bench:optimize` for the [fixed-parameter models](docs/OPTIMIZATION.md). Use `npm run bench` for quick feedback and `npm run bench:report` for both [end-to-end](docs/TOTAL.md) and [steady-state](docs/BENCHMARKS.md) results. Run the same workload in fresh processes on the same machine before and after your change. Report regressions alongside improvements. [Tinybench](https://github.com/tinylibs/tinybench) handles warmup, sampling and latency distributions. Timings are descriptive and do not gate CI.

Runtime changes should keep the package dependency-free. Benchmark and test tools belong in devDependencies.
