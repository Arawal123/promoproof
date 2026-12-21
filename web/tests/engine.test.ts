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
test("Every discovery frame agrees with a fresh checkout, including rejected cuts", async () => {
  for (let n = 0; n < 5; n++) {
    const c = JSON.parse(readFileSync("../scenarios/" + n + ".json", "utf8"));
    const spec = {
      initial: c.initial,
      source: c.source,
      reference: c.reference,
      limit: 500,
      seed: 73,
      guided: true,
    };
    const report = await search(spec);
    assert.deepEqual(report, await search(spec));
    assert.ok(report.witness);
    const actual = compile(c.source),
      expected = compile(c.reference);
    for (const event of report.events) {
      assert.equal(event.actual, evaluate(actual, event.basket).discount);
      assert.equal(event.expected, evaluate(expected, event.basket).discount);
      if (event.kind === "reduce")
        assert.equal(event.kept, event.issue === report.witness.issue);
    }
    assert.equal(
      report.events.filter((f) => f.kind === "candidate").length,
      report.explored,
    );
    assert.equal(report.events.at(-1)?.kind, "reproduce");
    assert.equal(report.events.at(-1)?.issue, report.witness.issue);
    const corrected = await search({ ...spec, source: c.reference });
    assert.equal(corrected.witness, null);
    assert.equal(corrected.explored, 500);
  }
});
