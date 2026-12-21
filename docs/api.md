# Connected mode and the transaction ledger

GitHub Pages runs the laboratory in memory. The two Java services add persistent versions, replayable verification jobs and reconciliation. The API and worker share PostgreSQL. Only the API accepts operator commands. The worker needs no incoming application traffic.

## Configure the operator service

Both processes require `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD`. The API also needs `ADMIN_TOKEN` with at least 24 characters. Generate a random token, keep it outside the repository and send it as `Authorization: Bearer <token>`. The API uses one operator identity. The audit trail records actions and versions, without individual operator attribution.

The API checks exact origins from comma-separated `ALLOWED_ORIGINS`. Defaults include the project Pages origin and local Vite on port 5173. An origin allows every project on that host. Narrow the list for sensitive environments. Use TLS, a trusted local frontend and a gateway with request quotas for any shared instance. Keep worker management endpoints private. Never put credentials in Vite environment variables.

Read the generated OpenAPI document with the bearer header at `GET /v3/api-docs`. Both apps listen on 8080 in their respective containers. On the API, `GET /api/v1/health` and Actuator health probes are public. Operator routes are stateless. Send a Content-Length for request bodies, capped at 1 MiB. Preserve `X-Correlation-ID` to find the request's queued work.

## Run an end-to-end example

The following Bash commands assume a running API, worker, curl, jq and an exported ADMIN_TOKEN. Change the API origin if needed. Use fresh version and receipt IDs when rerunning against a persistent database.

```bash
set -euo pipefail
base=${API_ORIGIN:-http://localhost:8080}/api/v1
api() { curl -fsS -H "Authorization: Bearer $ADMIN_TOKEN" "$@"; }
post() { api -H 'Content-Type: application/json' --data-binary "$2" "$base/$1"; }
wait_job() {
  for _ in $(seq 1 120); do
    result=$(api "$base/jobs/$1")
    case "$(jq -r .state <<<"$result")" in
      SUCCEEDED) jq . <<<"$result"; return 0 ;;
      DEAD) jq . <<<"$result"; return 1 ;;
    esac
    sleep 1
  done
  return 1
}

post policies '{"id":"fruit-1","family":"fruit","source":"promotion \"FRUIT\" { version: 1; when: count(\"MANGO\") >= 2; apply: fixed_off(INR 50); }"}'
post policies/fruit-1/validate '{}'
job=$(post policies/fruit-1/verify '{"initial":{"items":[{"sku":"MANGO","qty":2}],"store":"BOM","region":"IN-MH","zone":"Asia/Kolkata","at":"2027-01-01T00:00:00Z","member":false,"book":"v1"},"limit":500,"seed":17,"ceiling":5000}' | jq -r .id)
wait_job "$job"
post policies/fruit-1/publish '{}'

receipt='{"id":"TX1","store":"BOM","at":"2027-01-01T00:00:00Z","member":false,"items":"MANGO:2","observed":30000,"book":"v1","policy":"fruit-1"}'
job=$(post receipts "$receipt" | jq -r '.[0].jobId')
post receipts "$receipt" | jq .
wait_job "$job"
api "$base/reconciliation/cases?category=MISSING_DISCOUNT_PATTERN" | jq .
api "$base/audit?limit=10" | jq .
```

The synthetic receipt records ₹300.00. Two mangoes at ₹150.00 less ₹50.00 should cost ₹250.00. A recorded subtotal without the expected discount is evidence of a mismatch. Discovering its cause requires information from the original checkout. The second submission returns the original job ID and an explicit duplicate flag.

## HTTP contract

All routes below use the `/api/v1` prefix. Lists return arrays with `?limit=50&offset=0`, up to 100 rows. A 202 response acknowledges durable work. A SUCCEEDED verification job may still have a witness. Read `result.witness` and the version state before publishing.

| Method and route | Input or result |
|---|---|
| POST /policies/compile | JSON with source. Returns normalized IR or 422 with a diagnostic. |
| POST /evaluations | JSON with source and input using the checkout shape above. Returns lines, totals and trace. |
| POST /policies | New immutable version identified by id, optional family (defaults to default) and source. Returns 201. |
| GET /policies and /policies/{id} | Source, compiled IR, hash, state, publication time and active flag. |
| POST /policies/{id}/validate | Compile a draft. Failed diagnostics are audited. Correct mistakes with a new ID. |
| POST /policies/{id}/verify | Initial checkout, limit 100–5000, seed, optional ceiling in paise and optional reference source. |
| POST /policies/{id}/publish | Select a verified version as active within its family. |
| POST /policies/{id}/rollback | Reactivate an earlier published version. |
| POST /policies/{id}/retire | Prevent further selection. Historical receipts retain access to the frozen IR. |
| GET /policies/{id}/compare?to=other | Compare two validated versions over one page of reconciled inputs, reusing recorded unit prices. Counts are page-local. Unmapped rows are omitted. |
| POST /counterexamples/search | Verification payload plus source. Allows limits 1–5000. |
| GET /counterexamples/{id} | Stored report keyed by witness SHA-256. |
| POST /counterexamples/{id}/replay | Queue the persisted specification again. Compare witness IDs on the same engine revision. |
| POST /receipts | One JSON object. May include an Idempotency-Key HTTP header. |
| POST /receipts/import | Raw text/csv. One transaction per batch. |
| GET /reconciliation/cases | Optional category filter. Includes both matches and discrepancies with evidence. |
| GET /jobs and /jobs/{id} | State, attempts, stage progress, result, safe failure class and correlation ID. |
| GET /audit | Recent validation, publication, duplicate and reconciliation events. |

Malformed fields return 400, missing credentials 401, unknown versions 404, conflicting identifiers or illegal transitions 409, and oversized bodies 413. A failed bounded verification keeps the version VALIDATED. Each verification run stores its specification, settings and result. Passing only establishes coverage of those samples. A policy family has at most one active version. Explicit historical version IDs take precedence over the active pointer during ingestion.

## CSV and historical resolution

Send 1–500 data lines, no quoting, no commas within fields, with this exact header. Example synthetic records follow.

```csv
id,store,at,member,items,observed,book,policy
TX2,BOM,2027-01-01T00:00:00Z,false,MANGO:2|SOAP:1,31900,v1,fruit-1
TX3,BLR,2027-01-06T00:00:00Z,true,MANGO:2,25000,v1,fruit-1
```

Use anonymous identifiers of 1–64 ASCII letters, digits, underscores, dots, @ or hyphens. Avoid personal data. Enter UTC instants from 2000 through 2099 at microsecond precision or coarser. Quantities are positive, up to 100 units in aggregate. Monetary values are integer paise. The recorded book is evidence. The server chooses the latest book effective at the store at or before purchase. Both stores switch to v2 at 2027-01-05T00:00:00Z, increasing MANGO by ₹20. The provided policy must identify a version that has been published. The server does not infer a historical policy from deployment time. This permits retrospective testing on synthetic historical receipts.

Malformed CSV rows are listed by line number. A reference failure rolls back the entire batch. Unknown SKUs retain evidence as UNRESOLVED_CATALOG_MAPPING. WRONG_PRICE_BOOK takes precedence over amount differences. Other classifications are MATCH, MISSING_DISCOUNT_PATTERN and TOTAL_MISMATCH. A duplicate appears in the audit trail. Receipt totals alone cannot establish that specific promotions stacked incorrectly.

## Transaction boundaries and recovery

1. The API writes the receipt, normalized lines, audit record and an outbox row in one transaction. PostgreSQL primary and unique keys enforce receipt ID and request key uniqueness. Reusing either with different content yields 409. Replay with the original body and key after a network timeout.
2. Each worker atomically transfers up to 100 pending outbox events to jobs. Both dispatch and claim use row locks with SKIP LOCKED. The event UUID becomes the job primary key.
3. Claim increments the attempt number and commits a 90-second lease. Work proceeds outside the claim transaction. Completion checks state, lease deadline and attempt number before committing the result and its effects together. Expired attempts cannot overwrite newer work.
4. Exceptions reschedule after 2, 4 and 8 seconds. Four unsuccessful attempts end in DEAD. A crash leaves the lease behind until expiry. Delivery is at least once. There is no claim of exactly-once execution.
5. Stage progress is 0 for pending, 10 for claimed and 100 for committed. Inspect state for terminal failures. Polling defaults to 250 ms between batches of up to 25 jobs per replica. Change POLL_MS or replica count to tune dispatch.

Use `/actuator/metrics/promoproof.queue.depth` to inspect backlog and the worker's `promoproof.processing` timer to inspect execution. Follow the correlation and job UUIDs in structured logs. To investigate stalled work, inspect the outbox before retrying a receipt.

```sql
select o.id, o.correlation, o.delivered, j.state, j.attempts, j.available, j.failure
from outbox o left join jobs j using(id)
where j.state is distinct from 'SUCCEEDED'
order by o.created limit 50;
```

Run `mvn -pl worker-service -am test` with a Docker daemon. WorkerRecoveryTest blocks a receipt query with a PostgreSQL relation lock, waits until the worker is executing that query and forcibly terminates its JVM. It advances the remaining lease in the disposable test database, launches a replacement and requires a single matching case after two attempts. No production endpoint can trigger this exercise. The API integration tests separately exercise stale workers, concurrent imports, retry exhaustion, rejection of unverified publication, search replay, lifecycle transitions and transactional batch rollback.
