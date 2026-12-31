import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cwd = mkdtempSync(join(tmpdir(), "scalar-expr-"));
const run = (args, dir = cwd) =>
  execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
try {
  const [pkg] = JSON.parse(
    run(
      [process.env.npm_execpath, "pack", "--json", "--pack-destination", cwd],
      process.cwd(),
    ),
  );
  const files = [
    "LICENSE",
    "README.md",
    "package.json",
    ...["index", "expr", "runtime", "algebra"].flatMap((f) => [
      "dist/" + f + ".js",
      "dist/" + f + ".d.ts",
    ]),
  ];
  assert.deepEqual(pkg.files.map((f) => f.path).sort(), files.sort());
  writeFileSync(join(cwd, "package.json"), '{"type":"module","private":true}');
  run([
    process.env.npm_execpath,
    "install",
    "--offline",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
    "./" + pkg.filename,
  ]);
  const examples = readFileSync("README.md", "utf8")
    .replaceAll("\r\n", "\n")
    .split("```js\n")
    .slice(1)
    .map((block) => block.split("```")[0]);
  assert.equal(examples.length, 2);
  for (const example of examples) {
    writeFileSync(
      join(cwd, "demo.mjs"),
      'import assert from "node:assert/strict";\n' +
        example.replace(/^(.*?); +\/\/ (\d+)$/gm, "assert.equal($1,$2);"),
    );
    run(["demo.mjs"]);
    writeFileSync(join(cwd, "consumer.ts"), example);
    run([
      join(process.cwd(), "node_modules/typescript/bin/tsc"),
      "--noEmit",
      "--strict",
      "--module",
      "nodenext",
      "consumer.ts",
    ]);
  }
  console.log(pkg.filename, pkg.size, "bytes", pkg.integrity);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
