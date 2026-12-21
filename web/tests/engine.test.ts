import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, evaluate, type Result, type Rule } from "../src/engine";
import { search } from "../src/search";
import incident from "../../scenarios/0.json";
const vectors = JSON.parse(
  readFileSync("../verification-core/target/vectors.json", "utf8"),
);
const normalized = (r: Result) => ({
  ...r,
  trace: r.trace.map((d) => ({
    ...d,
    steps: d.steps.filter((_, i) => i !== 1),
  })),
});
test("Java IR and monetary decisions · " + vectors.length + " vectors", () => {
  for (const { program, input, result } of vectors) {
    const source = program.rules.map((r: Rule) => r.source).join("\n");
    assert.deepEqual(compile(source), program);
    assert.deepEqual(normalized(evaluate(program, input)), normalized(result));
  }
});
test("diagnostics and search replay", async () => {
  assert.throws(
    () => compile(incident.source.replace("INR", "USD")),
    /Expected INR/,
  );
  const spec = { ...incident, seed: 11, limit: 500 };
  const report = await search(spec);
  assert.equal(report.witness?.b.items.length, 1);
  assert.equal(report.witness?.issue, "Undercharge");
  assert.deepEqual(await search(spec), report);
  assert.equal(
    (await search({ ...spec, source: spec.reference })).witness,
    null,
  );
});
