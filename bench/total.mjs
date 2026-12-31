import { Bench } from "tinybench";
import { writeFileSync } from "node:fs";
import { cases, prepare } from "./cases.mjs";
const labels = ["Vanilla TypeScript", "Compile + run", "Interpret"];
const colors = ["#395594", "#008473", "#ac4b25"];
const counts = [1, 10, 100, 1000, 10000, 100000];
const totals = counts.map(() => [0, 0, 0]);
let checksum = 0;
const lines = [];
for (const [index, c] of cases.entries()) {
  const { methods, js } = prepare(c);
  const [, direct, data] = methods[0];
  const interpreter = methods[2][1];
  for (const [j, n] of counts.entries()) {
    const tasks = [() => direct, js, () => interpreter].map((get) => () => {
      const fn = get();
      let sum = 0;
      for (let i = 0; i < n; i++) sum += fn(data[i & 255]);
      checksum += sum;
    });
    const b = new Bench({
      time: 110,
      warmupTime: 45,
      iterations: 12,
      warmupIterations: 3,
      throws: true,
    });
    for (let k = 0; k < 3; k++) {
      const i = (index + j + k) % 3;
      b.add(labels[i], tasks[i]);
    }
    b.runSync();
    const values = labels.map((name, i) => {
      const { p50, p99, samplesCount } = b.getTask(name).result.latency;
      totals[j][i] += p50 * 1000;
      return (
        (p50 * 1000).toFixed(3) +
        " / " +
        (p99 * 1000).toFixed(3) +
        " (" +
        samplesCount +
        ")"
      );
    });
    lines.push("| " + [c[0], n, ...values].join(" | ") + " |");
  }
  console.log(c[0], totals[0]);
}
if (!Number.isFinite(checksum)) throw Error("Invalid checksum");
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 720" font-family="system-ui,sans-serif" font-size="15" fill="#192943" role="img" aria-label="Total time by reuse count, separate scale per group"><rect width="820" height="720" fill="#fafbfd"/>',
];
function label(x, y, str, size = 15) {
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
label(22, 34, "Nine formulas · total time in µs · lower is better", 23);
label(
  22,
  61,
  "Each group has its own linear scale. The green bar includes compilation.",
);
labels.forEach((l, i) => {
  svg.push(
    '<rect x="' +
      (22 + i * 245) +
      '" y="83" width="16" height="16" fill="' +
      colors[i] +
      '"/>',
  );
  label(46 + i * 245, 97, l);
});
const summary = [];
for (const [j, n] of counts.entries()) {
  const row = totals[j];
  const y = 125 + j * 99;
  const delta = (base) => ((1 - row[1] / base) * 100).toFixed(1) + "%";
  summary.push(
    "| " +
      [n, ...row.map((x) => x.toFixed(2)), delta(row[0]), delta(row[2])].join(
        " | ",
      ) +
      " |",
  );
  label(22, y + 25, n.toLocaleString("en-US") + "×", 18);
  label(22, y + 47, "per formula", 13);
  row.forEach((v, i) => {
    const width = (550 * v) / Math.max(...row);
    svg.push(
      '<rect x="145" y="' +
        (y + i * 24) +
        '" width="' +
        width +
        '" height="17" fill="' +
        colors[i] +
        '"/>',
    );
    label(153 + width, y + i * 24 + 14, v.toFixed(2));
  });
}
writeFileSync("docs/total.svg", svg.join("\n") + "\n</svg>\n");
writeFileSync(
  "docs/TOTAL.md",
  [
    "# How many times will you run the formula?",
    "",
    "![Total times across nine formulas](total.svg)",
    "",
    "Each row sums the median elapsed times of nine separate tasks per method, in microseconds. Savings are 100 × (1 − compiled time / baseline time). Negative savings mean compilation plus execution took longer.",
    "",
    "| Runs each | Vanilla TS | Compile + run | Interpret | Saved vs TS | Saved vs interpretation |",
    "|---:|---:|---:|---:|---:|---:|",
    ...summary,
    "",
    "## What the timer includes",
    "",
    "The [TypeScript functions](../bench/vanilla.ts) are handwritten and transpiled ahead of time. The other methods start with the same prebuilt expression tree. Every timed compiled task calls compile once, then evaluates the new function N times. Interpretation walks the tree every time. All methods cycle over the same 256 preallocated vectors and accumulate a checksum.",
    "",
    "These are warm-process measurements. Repeated compilation of identical source can benefit from engine caching. The one-call row measures one invocation per sample, excluding process startup, imports and tree construction. Short tasks are sensitive to timer overhead. For fixed formulas, start with handwritten code. For runtime formulas, compare with interpretation at your expected reuse count.",
    "",
    "Run `npm ci && npm run bench:report`. See [environment and separate steady-state results](BENCHMARKS.md). Each task warms up for 45 ms minimum (3 iterations) and is measured for at least 110 ms (12 iterations). Task order rotates by formula and count.",
    "",
    "## Per formula, median / p99 in µs (samples)",
    "",
    "| Formula | Calls | Vanilla TS | Compile + run | Interpret |",
    "|---|---:|---:|---:|---:|",
    ...lines,
    "",
  ].join("\n"),
);
