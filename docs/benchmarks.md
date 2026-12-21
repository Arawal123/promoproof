# Workload and measurement notes

From web after npm ci, run `npx tsx bench.ts`. This generates a compressed CSV containing 100,000 synthetic deliveries, including 5,000 duplicates. It uses the browser pricing code to generate observed totals and adds ₹1 to every thirteenth fresh row. Seven SKUs, two stores, two price books, member status, three offers and a deterministic seed of 73 make the dataset reproducible. The default output is ignored by Git.

A local run on a Windows machine with an Intel i5-1340P, 16 logical processors, 15.65 GiB visible RAM and Node v24.14.1 produced 100,000 rows including 7,308 altered fresh transactions. Decompression confirmed the data row count. Generation, pricing and gzip output took 2.471 s. A separate 500-sample browser-engine search took 54.84 ms. The process reported 98,236 KiB peak RSS. This was one run with no warmup or isolation. These numbers describe the generator and evaluator only.

## Optional end-to-end run

Start the isolated Compose stack from the README with the same credentials exported. For a small run in web use the following.

```bash
RECEIPTS=1000 CLIENTS=4 WORKERS=2 npx tsx bench.ts --compose
```

The live option scales the local workers, publishes a fresh synthetic policy, sends batches of 100, checks the unique acceptance count, samples queue depth, waits for persisted reconciliation cases and runs EXPLAIN ANALYZE on the case count. This writes real rows in the local database. The output includes submission throughput, batch p50/p95/p99, end-to-end rate including the drain check and query plan. Use an isolated stack. Small samples are for smoke testing. Database polling overhead, local JVM startup and caches affect results. Do not infer sustained capacity from these runs.

| Variable | Range |
|---|---|
| RECEIPTS | 1 to 1,000,000 |
| PRODUCTS | 1 to 7 |
| STORES | 1 to 2 |
| PROMOTIONS | 1 to 12 |
| DUPLICATE_EVERY | 0 disables duplicate injection, otherwise 1 to 100,000 |
| CLIENTS | 1 to 32 |
| WORKERS | 1 to 4 |
| OUTPUT | Path for the gzip file |

The 100,000-row file is a load-test input. The interactive CSV control accepts a maximum of 500 uncompressed data rows at a time. The live generator handles splitting and publication of its own policy ID.
