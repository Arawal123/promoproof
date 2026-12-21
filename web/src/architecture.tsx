import { useState } from "react";
import { compile, evaluate } from "./engine";
import { type Config, type Report } from "./search";
import { sample } from "./receipts";
import { ArrowUpRight } from "lucide-react";
export function Architecture({
  spec,
  report,
  repo,
}: {
  spec: Config;
  report?: Report;
  repo: string;
}) {
  const [i, set] = useState(0);
  let data: unknown[] = [];
  try {
    const p = compile(spec.source),
      a = evaluate(p, spec.initial);
    data = [
      { source: spec.source, normalized: p },
      {
        basket: spec.initial,
        subtotal: a.subtotal,
        allocations: a.lines,
        trace: a.trace,
      },
      report
        ? {
            lastSearch: report.spec,
            candidates: report.explored,
            recorded: report.events.filter((e) => e.kind === "candidate"),
          }
        : spec,
      report?.witness ?? "Run a search in Investigate to capture a witness.",
      {
        current: a.total,
        reference: evaluate(compile(spec.reference), spec.initial).total,
      },
      sample(0, "lab-v1"),
    ];
  } catch (e) {
    data = [String(e)];
  }
  const paths = [
    [
      "Compile",
      "A scanner reads PPL tokens. The browser checks fields and targets and orders rules by priority, then name. The Java parser builds a separate syntax tree. Both emit schema 1.",
      "web/src/engine.ts",
    ],
    [
      "Price",
      "Both engines use integer paise in their results. Java uses BigDecimal for percentages. The browser rounds the integer product half up, then applies caps and allocates cheapest first.",
      "compiler-core/src/main/java/io/promoproof/core/Checkout.java",
    ],
    [
      "Explore",
      "Guided discovery tries single products and reduced quantities first. A seeded generator also varies store, time and membership. Each basket runs against both policies until a failure or the budget limit.",
      "web/src/search.ts",
    ],
    [
      "Reduce & replay",
      "The minimizer tries dropping units, membership and eligible competing rules. It retains a change only if the same failure classification persists. The replay below uses browser observations from Investigate or the inspected discovery.",
      "web/src/search.ts",
    ],
    [
      "Compare",
      "A single basket passes through the current and reference versions. The comparison view can also reprice imported rows.",
      "web/src/main.tsx",
    ],
    [
      "Reconcile",
      "The browser generates synthetic CSV and checks each receipt against its historical price book. In connected mode PostgreSQL stores the receipt and outbox entry in one transaction.",
      "web/src/receipts.ts",
    ],
    [
      "Recover",
      "A Spring worker takes a database lease and commits the finding only if its attempt is current. A recovery test kills a worker JVM and starts another. These services run separately from GitHub Pages.",
      "worker-service/src/test/java/io/promoproof/worker/WorkerRecoveryTest.java",
    ],
    [
      "Verify",
      "Java emits vectors from seven fixtures. The TypeScript suite cross-checks their rules and monetary decisions. Playwright runs the browser flows before Pages deploys.",
      ".github/workflows/verify.yml",
    ],
  ];
  const [name, copy, file] = paths[i];
  return (
    <section className="card pad">
      <h2>Follow the data</h2>
      <div className="actions">
        {paths.map(([title], j) => (
          <button
            key={title}
            aria-pressed={i === j}
            className={i === j ? "primary" : ""}
            onClick={() => set(j)}
          >
            {j + 1} · {title}
          </button>
        ))}
      </div>
      <h3>{name}</h3>
      <p>{copy}</p>
      {data[i] !== undefined && (
        <pre>
          {typeof data[i] === "string"
            ? String(data[i])
            : JSON.stringify(data[i], null, 2)}
        </pre>
      )}
      <div className="actions">
        <a href={repo + "/blob/main/" + file}>Read implementation ↗</a> ·{" "}
        <a href={repo + "/actions"}>Build evidence ↗</a>
      </div>
    </section>
  );
}
