import { Bench } from "tinybench";
import { cpus } from "node:os";
import { writeFileSync } from "node:fs";
import { workloads, inputs, verify } from "./workloads.mjs";

const counts = [1, 10, 100, 1000, 10000, 100000];
const labels = workloads[0].methods.map(([name]) => name);
const totals = counts.map(() => labels.map(() => 0));
const rows = [],
  errors = [],
  last = [];
let checksum = 0;
for (const [index, w] of workloads.entries()) {
  const [absolute, scaled] = verify(w).at(-1);
  errors.push([w.name, absolute.toExponential(3), scaled.toExponential(3)]);
  for (const [j, n] of counts.entries()) {
    const b = new Bench({
      throws: true,
      time: 130,
      warmupTime: 50,
      warmupIterations: 3,
      iterations: 9,
    });
    for (let k = 0; k < labels.length; k++) {
      const [name, make] = w.methods[(index + j + k) % labels.length];
      b.add(name, () => {
        const run = make();
        let sum = 0;
        for (let i = 0; i < n; i++) sum += run(inputs[i & 4095]);
        checksum += sum;
      });
    }
    b.runSync();
    const times = labels.map((name, i) => {
      const { p50, p99, samplesCount } = b.getTask(name).result.latency;
      totals[j][i] += 1000 * p50;
      return (
        (p50 * 1000).toFixed(2) +
        " / " +
        (p99 * 1000).toFixed(2) +
        " (" +
        samplesCount +
        ")"
      );
    });
    rows.push([w.name, n, ...times]);
    if (n === 100000) {
      const [ts, tuned, , , opt] = labels.map(
        (name) => b.getTask(name).result.latency.p50,
      );
      last.push([
        w.name,
        ts.toFixed(3),
        tuned.toFixed(3),
        opt.toFixed(3),
        (100 * (1 - opt / ts)).toFixed(1) + "%",
      ]);
    }
    console.log(w.name, n, times.map((s) => s.split(" ")[0]).join(" "));
  }
}
if (!Number.isFinite(checksum)) throw Error("Invalid checksum");
function table(head, data) {
  return [head, head.map((_, i) => (i === 0 ? "---" : "---:")), ...data]
    .map((row) => "| " + row.join(" | ") + " |")
    .join("\n");
}
const fmt = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const saved = (actual, base) => (100 * (1 - actual / base)).toFixed(1) + "%";
const summary = totals.map((row, i) => [
  fmt(counts[i]),
  ...row.map((v) => v.toFixed(2)),
  saved(row[4], row[0]),
  saved(row[4], row[2]),
]);
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 930 990" font-family="system-ui,sans-serif" font-size="15" fill="#192943" role="img" aria-label="Total time including setup by number of calls"><rect width="930" height="990" fill="#fafbfd"/>',
];
const colors = ["#395594", "#7487af", "#ad5027", "#964b88", "#008473"];
function text(x, y, str, size = 15) {
  svg.push(
    '<text x="' +
      x +
      '" y="' +
      y +
      '" font-size="' +
      size +
      '">' +
      str +
      "</text>",
  );
}
function bar(x, y, width, i) {
  svg.push(
    '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      width +
      '" height="17" fill="' +
      colors[i] +
      '"/>',
  );
}
text(22, 36, "Four models · total time including setup (µs)", 24);
text(
  22,
  66,
  "Lower is better. Each group has its own linear scale. Savings compare Optimize with TS.",
);
labels.forEach((l, i) => {
  bar(22 + i * 170, 90, 17, i);
  text(46 + i * 170, 104, l);
});
for (const [j, row] of totals.entries()) {
  const y = 133 + j * 142;
  text(22, y + 28, fmt(counts[j]) + "×", 20);
  text(22, y + 52, "per model");
  const ratio = row[4] / row[0];
  text(
    22,
    y + 83,
    ratio > 1 ? fmt(ratio) + "× time" : saved(row[4], row[0]) + " saved",
    14,
  );
  row.forEach((v, i) => {
    const width = (550 * v) / Math.max(...row);
    bar(205, y + i * 24, width, i);
    text(213 + width, y + i * 24 + 14, fmt(v));
  });
}
writeFileSync("docs/optimization.svg", svg.join("\n") + "\n</svg>\n");
writeFileSync(
  "docs/OPTIMIZATION.md",
  [
    "# When a formula has fixed parameters",
    "",
    "![End-to-end time including setup](optimization.svg)",
    "",
    "Each number sums the median times of four models in microseconds. Negative savings mean extra time. Use the individual rows below to check how much each model contributes.",
    "",
    table(
      ["Calls each", ...labels, "Saved vs TS", "Saved vs Compile"],
      summary,
    ),
    "",
    "## Per model at 100,000 calls in milliseconds",
    "",
    table(["Model", "TS", "Tuned TS", "Optimize", "Saved vs TS"], last),
    "",
    "## What each method does",
    "",
    "- **TS** evaluates a handwritten loop over the original coefficients.",
    "- **Tuned TS** uses a handwritten setup pass that combines coefficients and specializes the loop for each model.",
    "- **Compile** generates JavaScript directly from the original tree.",
    "- **Bind** substitutes 192 fixed parameters and evaluates constant subtrees in order.",
    "- **Optimize** also enables algebraic simplification, including combining repeated products.",
    "",
    "Every timed sample prepares one function, then runs it N times on changing inputs. TypeScript transpilation, building the expression, making the parameter map and generating inputs happen outside the timer. The timed methods share the same preallocated vectors. The handwritten functions are [here](../bench/models.ts), with corresponding [expression trees](../bench/workloads.mjs).",
    "",
    "Each model has 64 terms. Weighted channels repeat four inputs. Damped harmonics repeat four frequencies. Piecewise scores share one gate. Distinct thresholds retain 64 separate hinges. Only the first three can collapse into a handful of terms.",
    "",
    "## Accuracy against the original TypeScript loop",
    "",
    "Each method runs on 4,096 seeded vectors per model, including both neighbors of the piecewise threshold and equality. Compile and Bind must match exactly on these inputs. The table reports the worst observed errors for Optimize. Scaled error divides absolute error by max(1, |reference|). Tests reject values above 1e-12. This measured tolerance does not guarantee accuracy on other expressions.",
    "",
    table(["Model", "Maximum absolute error", "Maximum scaled error"], errors),
    "",
    "## Individual times in µs, median / p99 (samples)",
    "",
    table(["Model", "Calls", ...labels], rows),
    "",
    "## Reproduce",
    "",
    "Run `npm ci` and `npm run bench:optimize`. Node " +
      process.version +
      ", V8 " +
      process.versions.v8 +
      ", " +
      process.platform +
      " " +
      process.arch +
      ", " +
      cpus()[0].model.trim() +
      ". The [Tinybench runner](../bench/optimize.mjs) rotates method order, warms each task for at least 50 ms and 3 iterations, then measures at least 130 ms and 9 iterations. Long runs with few samples have noisy tails. These are warm-process measurements. Repeated generation of identical code may hit engine caches. Short timings are sensitive to clock resolution. Rerun locally for your engine and data.",
    "",
  ].join("\n"),
);
console.log(summary);
