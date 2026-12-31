# When a formula has fixed parameters

![End-to-end time including setup](optimization.svg)

Each number sums the median times of four models in microseconds. Negative savings mean extra time. Use the individual rows below to check how much each model contributes.

| Calls each | TS | Tuned TS | Compile | Bind | Optimize | Saved vs TS | Saved vs Compile |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.50 | 1.50 | 250.70 | 392.20 | 395.70 | -26280.0% | -57.8% |
| 10 | 12.10 | 2.60 | 265.80 | 327.90 | 384.70 | -3079.3% | -44.7% |
| 100 | 120.10 | 14.20 | 363.50 | 386.20 | 395.30 | -229.1% | -8.7% |
| 1,000 | 1219.50 | 146.60 | 1424.55 | 1039.70 | 543.50 | 55.4% | 61.8% |
| 10,000 | 12403.10 | 1770.85 | 12596.65 | 7698.85 | 2148.20 | 82.7% | 82.9% |
| 100,000 | 132456.50 | 18463.30 | 121857.05 | 74546.70 | 18473.40 | 86.1% | 84.8% |

## Per model at 100,000 calls in milliseconds

| Model | TS | Tuned TS | Optimize | Saved vs TS |
| --- | ---: | ---: | ---: | ---: |
| Weighted channels | 8.982 | 1.554 | 1.372 | 84.7% |
| Damped harmonics | 103.291 | 5.825 | 5.985 | 94.2% |
| Piecewise score | 10.142 | 1.915 | 1.952 | 80.8% |
| Distinct thresholds | 10.042 | 9.169 | 9.164 | 8.7% |

## What each method does

- **TS** evaluates a handwritten loop over the original coefficients.
- **Tuned TS** uses a handwritten setup pass that combines coefficients and specializes the loop for each model.
- **Compile** generates JavaScript directly from the original tree.
- **Bind** substitutes 192 fixed parameters and evaluates constant subtrees in order.
- **Optimize** also enables algebraic simplification, including combining repeated products.

Every timed sample prepares one function, then runs it N times on changing inputs. TypeScript transpilation, building the expression, making the parameter map and generating inputs happen outside the timer. The timed methods share the same preallocated vectors. The handwritten functions are [here](../bench/models.ts), with corresponding [expression trees](../bench/workloads.mjs).

Each model has 64 terms. Weighted channels repeat four inputs. Damped harmonics repeat four frequencies. Piecewise scores share one gate. Distinct thresholds retain 64 separate hinges. Only the first three can collapse into a handful of terms.

## Accuracy against the original TypeScript loop

Each method runs on 4,096 seeded vectors per model, including both neighbors of the piecewise threshold and equality. Compile and Bind must match exactly on these inputs. The table reports the worst observed errors for Optimize. Scaled error divides absolute error by max(1, |reference|). Tests reject values above 1e-12. This measured tolerance does not guarantee accuracy on other expressions.

| Model | Maximum absolute error | Maximum scaled error |
| --- | ---: | ---: |
| Weighted channels | 1.776e-14 | 8.690e-16 |
| Damped harmonics | 1.776e-14 | 1.837e-15 |
| Piecewise score | 2.842e-14 | 9.602e-16 |
| Distinct thresholds | 0.000e+0 | 0.000e+0 |

## Individual times in µs, median / p99 (samples)

| Model | Calls | TS | Tuned TS | Compile | Bind | Optimize |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Weighted channels | 1 | 0.10 / 0.20 (988593) | 0.20 / 0.40 (728373) | 40.90 / 121.86 (2768) | 47.80 / 114.50 (2400) | 41.80 / 96.37 (2764) |
| Weighted channels | 10 | 0.90 / 1.60 (140273) | 0.20 / 0.40 (518989) | 41.50 / 79.99 (2906) | 48.00 / 96.70 (2535) | 41.40 / 88.73 (2885) |
| Weighted channels | 100 | 8.50 / 14.40 (14564) | 1.20 / 2.00 (106428) | 47.70 / 91.44 (2533) | 51.70 / 105.74 (2365) | 42.80 / 87.90 (2812) |
| Weighted channels | 1000 | 87.90 / 145.44 (1444) | 10.50 / 23.10 (11722) | 111.00 / 173.35 (1128) | 89.00 / 162.38 (1387) | 54.80 / 114.79 (2110) |
| Weighted channels | 10000 | 856.10 / 1508.54 (145) | 150.70 / 248.22 (830) | 741.25 / 1205.80 (168) | 468.90 / 709.02 (266) | 173.80 / 302.04 (716) |
| Weighted channels | 100000 | 8981.80 / 9928.48 (15) | 1553.90 / 2610.22 (78) | 7215.70 / 8153.07 (18) | 4295.65 / 4881.88 (30) | 1371.60 / 1879.70 (91) |
| Damped harmonics | 1 | 1.20 / 2.00 (108258) | 0.60 / 1.00 (218860) | 65.90 / 124.80 (1851) | 79.70 / 164.66 (1518) | 69.80 / 145.10 (1705) |
| Damped harmonics | 10 | 9.50 / 16.40 (12817) | 1.00 / 1.70 (131589) | 75.00 / 144.06 (1549) | 85.10 / 172.59 (1428) | 69.30 / 145.82 (1740) |
| Damped harmonics | 100 | 93.70 / 157.60 (1345) | 4.80 / 8.50 (24857) | 157.50 / 304.17 (791) | 134.00 / 244.28 (919) | 73.90 / 158.34 (1566) |
| Damped harmonics | 1000 | 939.00 / 1550.25 (132) | 45.00 / 83.90 (2760) | 982.35 / 1500.52 (126) | 617.20 / 952.74 (204) | 121.10 / 237.39 (1012) |
| Damped harmonics | 10000 | 9602.80 / 10189.93 (14) | 562.45 / 846.96 (220) | 9770.30 / 11544.91 (14) | 5523.90 / 6062.37 (24) | 652.20 / 980.73 (191) |
| Damped harmonics | 100000 | 103291.10 / 135699.33 (9) | 5825.50 / 6283.05 (23) | 94627.00 / 113271.76 (9) | 54757.20 / 73778.66 (9) | 5985.30 / 6337.46 (22) |
| Piecewise score | 1 | 0.10 / 0.30 (990892) | 0.20 / 0.40 (506447) | 80.10 / 149.68 (1477) | 102.50 / 208.57 (1179) | 111.60 / 241.70 (1067) |
| Piecewise score | 10 | 0.90 / 1.80 (131725) | 0.30 / 0.60 (374381) | 81.30 / 165.20 (1376) | 102.80 / 215.91 (1142) | 110.60 / 233.44 (1102) |
| Piecewise score | 100 | 9.30 / 17.00 (13159) | 1.20 / 2.30 (91097) | 87.30 / 974.28 (1092) | 108.80 / 512.85 (926) | 114.10 / 365.01 (928) |
| Piecewise score | 1000 | 95.90 / 161.28 (1306) | 12.30 / 25.13 (9675) | 158.80 / 302.31 (782) | 164.60 / 312.82 (741) | 126.40 / 282.31 (950) |
| Piecewise score | 10000 | 965.10 / 1376.22 (130) | 176.00 / 274.40 (701) | 872.70 / 1441.77 (140) | 739.90 / 1120.60 (168) | 286.30 / 521.67 (419) |
| Piecewise score | 100000 | 10141.90 / 10816.63 (13) | 1915.10 / 2222.21 (69) | 8150.65 / 9198.52 (16) | 6556.35 / 6917.69 (20) | 1952.00 / 2269.90 (67) |
| Distinct thresholds | 1 | 0.10 / 0.30 (936540) | 0.50 / 3.20 (130031) | 63.80 / 196.67 (1710) | 162.20 / 218.07 (906) | 172.50 / 375.09 (596) |
| Distinct thresholds | 10 | 0.80 / 1.40 (151936) | 1.10 / 2.40 (92226) | 68.00 / 320.16 (1529) | 92.00 / 289.60 (1217) | 163.40 / 318.22 (742) |
| Distinct thresholds | 100 | 8.60 / 14.80 (14604) | 7.00 / 12.80 (17406) | 71.00 / 145.10 (1735) | 91.70 / 180.19 (1306) | 164.50 / 325.47 (736) |
| Distinct thresholds | 1000 | 96.70 / 153.61 (1298) | 78.80 / 127.35 (1588) | 172.40 / 305.92 (699) | 168.90 / 300.26 (722) | 241.20 / 437.77 (513) |
| Distinct thresholds | 10000 | 979.10 / 1492.35 (128) | 881.70 / 1160.42 (144) | 1212.40 / 1686.98 (103) | 966.15 / 1198.19 (132) | 1035.90 / 1287.47 (123) |
| Distinct thresholds | 100000 | 10041.70 / 13240.69 (13) | 9168.80 / 9765.22 (15) | 11863.70 / 12624.66 (11) | 8937.50 / 9237.03 (15) | 9164.50 / 10728.99 (15) |

## Reproduce

Run `npm ci` and `npm run bench:optimize`. Node v24.22.3, V8 13.6.233.17-node.63, win32 x64, AMD Ryzen 9 5900X 12-Core Processor. The [Tinybench runner](../bench/optimize.mjs) rotates method order, warms each task for at least 50 ms and 3 iterations, then measures at least 130 ms and 9 iterations. Long runs with few samples have noisy tails. These are warm-process measurements. Repeated generation of identical code may hit engine caches. Short timings are sensitive to clock resolution. Rerun locally for your engine and data.
