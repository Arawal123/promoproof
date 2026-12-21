import { catalog, compile, evaluate } from "./src/engine";
import { header } from "./src/receipts";
import { search } from "./src/search";
import { cpus, totalmem, platform } from "node:os";
import { createWriteStream } from "node:fs";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import sample from "../scenarios/0.json";

function setting(name: string, defaultValue: number, min: number, max: number) {
  const value = Number(process.env[name] ?? defaultValue);
  if (!Number.isInteger(value) || value < min || value > max)
    throw Error(name + " outside " + min + ".." + max);
  return value;
}
const size = setting("RECEIPTS", 100000, 1, 1000000);
const products = Object.keys(catalog).slice(0, setting("PRODUCTS", 7, 1, 7));
const stores = setting("STORES", 2, 1, 2),
  promotions = setting("PROMOTIONS", 3, 1, 12);
const duplicateEvery = setting("DUPLICATE_EVERY", 20, 0, 100000);
const clients = setting("CLIENTS", 4, 1, 32),
  workers = setting("WORKERS", 1, 1, 4);
const live = process.argv.includes("--compose");
const prefix = live ? "run" + Date.now() : "synthetic";
const policy = prefix + "-v1";
const code = Array.from(
  { length: promotions },
  (_, i) =>
    'promotion "DEAL_' +
    i +
    '" { version: 1; when: count("' +
    products[i % products.length] +
    '") >= 2; apply: percent_off("' +
    products[i % products.length] +
    '", ' +
    (5 + i) +
    "); }",
).join("\n");
const compiled = compile(code);
const t0 = performance.now();
const run = await search({
  source: code,
  reference: code,
  initial: sample.initial,
  limit: 500,
  seed: 73,
});
if (run.witness) throw Error("unexpected violation");
const verificationMs = performance.now() - t0;
const api = async (path: string, body?: unknown) => {
  const r = await fetch("http://127.0.0.1:8080/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.ADMIN_TOKEN,
      "Content-Type":
        typeof body === "string" ? "text/csv" : "application/json",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw Error(path + " HTTP " + r.status);
  return r.json();
};
const wait = () => new Promise((r) => setTimeout(r, 500));
const docker = (...args: string[]) =>
  execFileSync("docker", ["compose", ...args], { encoding: "utf8" }).trim();
const query = (sql: string) =>
  docker(
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "proof",
    "-d",
    "promoproof",
    "-Atc",
    sql,
  );
if (live) {
  if (!process.env.ADMIN_TOKEN) throw Error("Set ADMIN_TOKEN");
  docker("up", "--wait", "--no-build", "--scale", "worker=" + workers);
  await api("policies", { id: policy, family: policy, source: code });
  await api("policies/" + policy + "/validate", {});
  const job = await api("policies/" + policy + "/verify", {
    initial: sample.initial,
    seed: 73,
    limit: 500,
  });
  for (let i = 0; i < 120; i++) {
    const j = await api("jobs/" + job.id);
    if (j.state === "SUCCEEDED") break;
    if (j.state === "DEAD") throw Error("Verification job failed");
    await wait();
  }
  await api("policies/" + policy + "/publish", {});
}
let state = 73;
const rand = (n: number) => {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor((state * n) / 4294967296);
};
const zip = createGzip(),
  output = process.env.OUTPUT ?? "synthetic.csv.gz";
const saved = pipeline(zip, createWriteStream(output));
const start = performance.now();
let previous = "",
  duplicates = 0,
  altered = 0;
const batches: string[] = [];
let batch = header + "\n";
zip.write(batch);
for (let i = 1; i <= size; i++) {
  if (i > 1 && duplicateEvery && i % duplicateEvery === 0) {
    duplicates++;
  } else {
    const store = stores === 2 && rand(2) ? "BLR" : "BOM";
    const late = rand(2) === 1;
    const b = {
      ...sample.initial,
      store,
      member: !!rand(2),
      region: store === "BOM" ? "IN-MH" : "IN-KA",
      book: late ? "v2" : "v1",
      at: late ? "2027-01-07T12:00:00Z" : "2027-01-03T12:00:00Z",
      items: Array.from({ length: 1 + rand(4) }, () => ({
        sku: products[rand(products.length)],
        qty: 1 + rand(4),
      })),
    };
    const r = evaluate(compiled, b);
    const delta = i % 13 === 0 ? 100 : 0;
    if (delta) altered++;
    previous =
      [
        prefix + "-" + i,
        store,
        b.at,
        b.member,
        b.items.map((l) => l.sku + ":" + l.qty).join("|"),
        r.total + delta,
        b.book,
        policy,
      ].join(",") + "\n";
  }
  if (!zip.write(previous)) await once(zip, "drain");
  if (live) {
    batch += previous;
    if (i % 100 === 0 || i === size) {
      batches.push(batch);
      batch = header + "\n";
    }
  }
}
zip.end();
await saved;
const generationMs = performance.now() - start;
console.log({
  cpu: cpus()[0].model,
  platform: platform(),
  threads: cpus().length,
  ramGiB: totalmem() / 2 ** 30,
  node: process.version,
  size,
  stores,
  products: products.length,
  promotions,
  duplicates,
  altered,
  verificationMs,
  generationMs,
  peakRssKiB: process.resourceUsage().maxRSS,
});
if (live) {
  const begin = performance.now(),
    latency: number[] = [];
  let cursor = 0,
    accepted = 0;
  await Promise.all(
    Array.from({ length: clients }, async () => {
      while (cursor < batches.length) {
        const csv = batches[cursor++],
          before = performance.now();
        const res = await api("receipts/import", csv);
        latency.push(performance.now() - before);
        accepted += res.filter(
          (r: { duplicate: boolean }) => !r.duplicate,
        ).length;
      }
    }),
  );
  const elapsed = performance.now() - begin;
  if (accepted !== size - duplicates)
    throw Error("Invalid deduplication count");
  latency.sort((a, b) => a - b);
  const pct = (p: number) => latency[Math.ceil(latency.length * p) - 1];
  const count =
    "select count(*) from reconciliation_cases where id like '" +
    prefix +
    "-%'";
  const queue = await fetch(
    "http://127.0.0.1:8080/actuator/metrics/promoproof.queue.depth",
    { headers: { Authorization: "Bearer " + process.env.ADMIN_TOKEN } },
  );
  const depth = (await queue.json()).measurements[0].value;
  while (Number(query(count)) !== accepted) {
    if (performance.now() - begin > 3600000)
      throw Error("Queue did not drain within 1 hour");
    await wait();
  }
  const duration = performance.now() - begin;
  console.log({
    clients,
    workers,
    accepted,
    queueAfterSubmit: depth,
    ingressRowsPerSec: (size * 1000) / elapsed,
    endToEndUniquePerSec: (accepted * 1000) / duration,
    batchMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) },
  });
  console.log(query("EXPLAIN (ANALYZE,BUFFERS) " + count));
}
