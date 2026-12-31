# Repeated numerical evaluation

Node v24.22.3 (V8 13.6.233.17-node.63), win32 x64, AMD Ryzen 9 5900X 12-Core Processor. Tinybench 6.2.6, mathjs 15.3.0.

Each cell shows **median / p99 (sample count)**. Lower times are better. One run on one machine gives a useful baseline. Engine versions, CPU load and formula shape can change the ranking.

## Evaluation in nanoseconds per input

| Formula | Handwritten JS | scalar-expr JS | scalar-expr interpreter | mathjs compiled |
|---|---:|---:|---:|---:|
| Affine | 13.3 / 88.3 (47909) | 13.7 / 50.8 (35887) | 72.3 / 833.5 (8046) | 384.8 / 12692.3 (1481) |
| Dot product | 18.4 / 140.5 (30536) | 15.6 / 69.4 (22673) | 319.9 / 4048.7 (2460) | 2036.9 / 71006.9 (306) |
| Cubic | 14.8 / 69.8 (40636) | 15.6 / 59.8 (53185) | 167.2 / 2149.9 (3357) | 644.9 / 7555.8 (1183) |
| Clipped score | 12.1 / 53.5 (68289) | 12.1 / 73.8 (54633) | 128.9 / 1603.3 (5036) | 13311.7 / 342141.5 (40) |
| Logistic | 30.1 / 245.0 (24692) | 30.1 / 231.7 (21297) | 150.8 / 3656.5 (2649) | 544.1 / 7934.6 (1209) |
| Damped wave | 37.1 / 271.1 (19097) | 37.1 / 239.6 (13944) | 311.3 / 9966.7 (2105) | 1519.1 / 24889.8 (467) |
| Compound growth | 36.7 / 258.9 (16222) | 37.9 / 325.8 (10621) | 156.8 / 1212.9 (2338) | 509.8 / 13110.7 (1239) |
| Two branches | 14.5 / 119.6 (25385) | 14.5 / 74.3 (57474) | 160.5 / 1417.2 (4688) | 826.2 / 9391.0 (879) |
| Shared radius | 14.5 / 83.7 (7680) | 15.2 / 91.2 (42359) | 292.6 / 8490.2 (1791) | 1438.9 / 26055.4 (566) |

Each sample averages a batch of 256 changing inputs. Percentiles describe batch averages, so they hide individual call spikes. Handwritten JS and scalar-expr read the same Float64Array vectors. mathjs uses equivalent preallocated named scopes and supports a broader type system. Its tree repeats the radius calculation. The handwritten and scalar-expr versions explicitly share it.

## Compilation in microseconds per function

| Formula | scalar-expr JS | mathjs |
|---|---:|---:|
| Affine | 4.4 / 51.0 (25837) | 3.5 / 14.2 (44418) |
| Dot product | 9.0 / 95.8 (14477) | 12.9 / 97.5 (7009) |
| Cubic | 5.7 / 89.4 (18267) | 6.6 / 42.3 (25091) |
| Clipped score | 5.7 / 37.0 (19845) | 6.1 / 55.7 (27287) |
| Logistic | 4.4 / 33.2 (38317) | 4.4 / 31.1 (39267) |
| Damped wave | 5.3 / 46.6 (34448) | 6.2 / 65.0 (12992) |
| Compound growth | 4.9 / 78.2 (14506) | 6.0 / 45.4 (22484) |
| Two branches | 6.0 / 50.7 (21353) | 8.4 / 58.8 (20222) |
| Shared radius | 6.1 / 42.8 (15025) | 12.9 / 185.0 (10234) |

Each sample compiles one prebuilt tree. Parsing, building the tree and first execution are excluded. Repeating the same source can hit V8 caches. Cold startup can cost more.

## Reproduce

Run `npm ci` and `npm run bench:report` from a clean checkout on an idle machine. Use `npm run bench` for a short preview. Compare multiple fresh processes before drawing conclusions about small differences.

The [formulas](../bench/cases.mjs) check every method against independent JavaScript on each seeded input (absolute or relative tolerance 1e-12). The [runner](../bench/run.mjs) rotates task order and accumulates results. Each synchronous task warms up for at least 100 ms and 10 samples, then runs for at least 350 ms and 40 samples. Timings include loop and call overhead. No simplification is applied.
