# PROMOPROOF: The compiler that finds the smallest shopping basket capable of breaking a promotional rule.

[**Run the live investigation**](https://arawal123.github.io/promoproof/#lab) · [Builds and deployments](https://github.com/Arawal123/promoproof/actions) · [Implementation guide](docs/language.md)

[![Verify and publish](https://github.com/Arawal123/promoproof/actions/workflows/verify.yml/badge.svg)](https://github.com/Arawal123/promoproof/actions/workflows/verify.yml)

A shop promises ₹50 off a pair of mangoes. Its register gives ₹51. Which products make that happen?

Click **Find the failing transaction**. PromoProof evaluates generated baskets, drops the soap, membership and paper bag, then tries a single mango. The error disappears. Restoring the second mango reproduces the ₹1 loss, with a ₹249 checkout where ₹250 was intended. The smallest basket shown is locally minimal under the engine’s reduction operations.

[![Live investigation with the ₹1 discrepancy and four original units](docs/design/laptop.png)](https://arawal123.github.io/promoproof/#lab)

## A 30-second walkthrough

1. Open the [One-Rupee Mystery](https://arawal123.github.io/promoproof/#lab). The browser compiles two PPL programs and prices the sample. Select **Find the failing transaction**. The event player slows down recorded evaluations. Pause or step through decisions.
2. Inspect the two-mango result, then choose **Test corrected rule**. The browser replaces the current version with the reference for that run. It checks the sampled baskets, including a separate transaction-wide cap in this incident.
3. Expand **Inspect execution evidence** to see rule expressions, hashes, per-line allocations, accepted and rejected reductions and an exportable witness. **Compare policies** opens the same minimized input under both versions.
4. For another experiment, open [Compiler](https://arawal123.github.io/promoproof/#compiler), select a scenario, edit its rule, compile and evaluate. Change the store, membership or timestamp in [Investigate](https://arawal123.github.io/promoproof/#investigate).
5. In [Receipts](https://arawal123.github.io/promoproof/#receipts), download the sample, change an observed amount, import the CSV and reconcile. Inspect each row. Open [System](https://arawal123.github.io/promoproof/#system) for the data path, source and optional authenticated API. Check [Actions](https://github.com/Arawal123/promoproof/actions) for CI and the Pages environment.

## What Makes This More Than a CRUD Project?

* A handwritten lexer and parser produce typed predicates, checked discount effects and ordered schema-1 rules. Exact paise calculations, half-up percentages and explicit offset windows make decisions reproducible.
* The search compares candidate and reference results, checks pricing invariants, then repeatedly reduces a failing basket. Every accepted change must preserve the failure classification. Rejected changes explain why the remaining units matter.
* PostgreSQL commits the receipt, its lines, audit and work request together. Separate workers claim expiring leases. A stale attempt cannot commit over a newer one. A Testcontainers test kills a real worker during a query and checks recovery.
* The Java test suite generates checkout vectors. CI compares those with the TypeScript engine before publishing. GSAP renders recorded browser events and has no role in computing prices.

## Architecture

```mermaid
flowchart LR
  Pages[GitHub Pages] --> Browser[React + TypeScript]
  Browser --> PPL[Browser compiler and evaluator]
  PPL --> Search[Search and local reduction]
  Browser -. explicit connection .-> API[Spring Boot API]
  API --> DB[(PostgreSQL + Flyway)]
  DB --> Worker[Leased worker]
  Worker --> DB
  API --> Java[Java compiler and verification core]
  Worker --> Java
  Java -. CI vectors .-> PPL
```

The live site uses a synthetic catalog, with no backend dependency. Browser uploads and results stay in tab memory. The optional API and worker use Java 21, Spring Boot, Spring Data JPA, JDBC, Security, Actuator and PostgreSQL. Their Docker Compose smoke test runs in GitHub Actions. AKS is a deployment target. No live Azure environment is claimed.

## Quick start

Node 24 and npm suffice for the browser lab.

```bash
git clone https://github.com/Arawal123/promoproof.git
cd promoproof/web
npm ci
npm run dev
# http://localhost:5173/promoproof/
```

For persistent mode, run these Bash commands from the repository root with Docker Compose, OpenSSL, curl and jq. Keep generated credentials private and retain the database password for subsequent restarts.

```bash
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
export ADMIN_TOKEN=$(openssl rand -hex 32)
docker compose up --build --wait
bash scripts/smoke.sh
```

The smoke test creates a synthetic policy, runs a worker verification, publishes it, ingests a deliberately mismatched receipt and checks deduplication. For interactive use, open System in the local lab. Set the API origin to `http://localhost:8080` and supply the generated operator token. Use `docker compose down` to stop services while preserving data.

## Tests

With JDK 21, Maven 3.9, Node 24 and Docker available, run these in order. The Java build produces the browser test vectors.

```bash
mvn -B -ntp spotless:check verify
cd web
npm ci
npm run format
npm test
npm run build
npx playwright install --with-deps --only-shell chromium
npm run e2e
PUBLIC_SITE=https://arawal123.github.io/promoproof/ npm run e2e
```

## Documentation and limits

* [PPL, monetary semantics, compiler, search and conformance](docs/language.md)
* [API examples, CSV, audit, outbox and recovery](docs/api.md)
* [Six incidents and a walkthrough of the design](docs/design/README.md)
* [Architecture decisions, AKS, Kubernetes and troubleshooting](docs/operations.md)
* [100,000-row generator, methodology and measured results](docs/benchmarks.md)

Bounds matter. Sampled search cannot establish universal correctness. Java and browser seed sequences differ. The catalog contains seven SKUs at two Indian stores. Reconciliation uses an explicitly identified published rule version. A mismatch alone cannot establish why a third-party register produced a total. The private API uses one operator identity. Broader catalogs, independently managed policy schedules, per-operator access control and more diverse generated programs are useful next steps.
