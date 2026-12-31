import { Bench } from "tinybench";
import { cpus } from "node:os";
import { readFileSync, writeFileSync } from "node:fs";
import { cases, prepare } from "./cases.mjs";
const report = process.argv.includes("--report");
const packages = JSON.parse(readFileSync("package-lock.json")).packages;
const version = (name) => packages["node_modules/" + name].version;
const time = report ? 350 : 80;
let checksum = 0,
  last;
const rows = [],
  setup = [];
for (const [index, c] of cases.entries()) {
  const { methods, js, math } = prepare(c);
  const bench = new Bench({
    time,
    warmupTime: 100,
    iterations: 40,
    warmupIterations: 10,
    throws: true,
  });
  const tasks = methods.map(([id, fn, data]) => [
    id,
    () => {
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += fn(data[i]);
      checksum += sum;
    },
  ]);
  tasks.push(
    [
      "js setup",
      () => {
        last = js();
      },
    ],
    [
      "math setup",
      () => {
        last = math();
      },
    ],
  );
  const shift = index % tasks.length;
  for (const [name, fn] of [...tasks.slice(shift), ...tasks.slice(0, shift)])
    bench.add(name, fn);
  bench.runSync();
  const cells = tasks.map(([id], i) => {
    const { p50, p99, samplesCount } = bench.getTask(id).result.latency;
    const format = (n) => (n * (i < 4 ? 1e6 / 256 : 1e3)).toFixed(1);
    return format(p50) + " / " + format(p99) + " (" + samplesCount + ")";
  });
  rows.push("| " + [c[0], ...cells.slice(0, 4)].join(" | ") + " |");
  setup.push("| " + [c[0], ...cells.slice(4)].join(" | ") + " |");
  console.log(rows.at(-1));
  console.log(setup.at(-1));
}
if (!Number.isFinite(checksum) || !last) throw Error("Invalid benchmark state");
if (report)
  writeFileSync(
    "docs/BENCHMARKS.md",
    [
      "# Repeated numerical evaluation",
      "",
      "Node " +
        process.version +
        " (V8 " +
        process.versions.v8 +
        "), " +
        process.platform +
        " " +
        process.arch +
        ", " +
        cpus()[0].model.trim() +
        ". Tinybench " +
        version("tinybench") +
        ", mathjs " +
        version("mathjs") +
        ".",
      "",
      "Each cell shows **median / p99 (sample count)**. Lower times are better. One run on one machine gives a useful baseline. Engine versions, CPU load and formula shape can change the ranking.",
      "",
      "## Evaluation in nanoseconds per input",
      "",
      "| Formula | Handwritten JS | scalar-expr JS | scalar-expr interpreter | mathjs compiled |",
      "|---|---:|---:|---:|---:|",
      ...rows,
      "",
      "Each sample averages a batch of 256 changing inputs. Percentiles describe batch averages, so they hide individual call spikes. Handwritten JS and scalar-expr read the same Float64Array vectors. mathjs uses equivalent preallocated named scopes and supports a broader type system. Its tree repeats the radius calculation. The handwritten and scalar-expr versions explicitly share it.",
      "",
      "## Compilation in microseconds per function",
      "",
      "| Formula | scalar-expr JS | mathjs |",
      "|---|---:|---:|",
      ...setup,
      "",
      "Each sample compiles one prebuilt tree. Parsing, building the tree and first execution are excluded. Repeating the same source can hit V8 caches. Cold startup can cost more.",
      "",
      "## Reproduce",
      "",
      "Run `npm ci` and `npm run bench:report` from a clean checkout on an idle machine. Use `npm run bench` for a short preview. Compare multiple fresh processes before drawing conclusions about small differences.",
      "",
      "The [formulas](../bench/cases.mjs) check every method against independent JavaScript on each seeded input (absolute or relative tolerance 1e-12). The [runner](../bench/run.mjs) rotates task order and accumulates results. Each synchronous task warms up for at least 100 ms and 10 samples, then runs for at least " +
        time +
        " ms and 40 samples. Timings include loop and call overhead. No simplification is applied.",
      "",
    ].join("\n"),
  );
