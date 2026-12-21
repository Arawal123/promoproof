import { useInspectionMotion } from "./motion";
import { useState, useMemo, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  SkipForward,
  Terminal,
  FileCode2,
  GitCompareArrows,
  SquareStack,
} from "lucide-react";
import { money, Trace } from "./components";
import { Specimen } from "./specimens";
import { type Config, type Report, type Observation, search } from "./search";
import {
  catalog,
  compile,
  evaluate,
  type Basket,
  type Result,
  type Program,
} from "./engine";

type Incident = {
  title: string;
  story: string;
  fix: string;
  source: string;
  reference: string;
  initial: Basket;
};
type Properties = {
  cases: Incident[];
  index: number;
  spec: Config;
  load: (index: number) => void;
  go: (index: number) => void;
  actual?: Result;
  expected?: Result;
  error: string;
  inspect: (report: Report, page: number) => void;
  download: (name: string, data: unknown) => void;
};
const signed = (v: number) => (v > 0 ? "+" : "") + money(v);
const simple = (v: number) => money(v).replace(/\.00$/, "");
const pad = (n: number) => String(n).padStart(2, "0");
const words = (b: Basket) =>
  b.items.map(({ sku, qty }) => qty + " × " + catalog[sku][0]).join(", ") ||
  "Empty basket";
const count = (b: Basket) => b.items.reduce((sum, i) => sum + i.qty, 0);
const names = [
  "A voucher pays too much",
  "The discount starts late",
  "Two discounts stack",
  "A free sample takes the discount",
  "A mini pack qualifies",
];
export const rules = [
  "Two full-size mangoes should unlock a ₹50 discount in Maharashtra.",
  "The mango offer should start at midnight in Mumbai.",
  "Members should get just the higher-priority care offer.",
  "Buy three care items and get the cheapest free. Samples don’t count.",
  "Only full-size mangoes qualify for the two-for-one deal.",
  "Two deliveries of the same receipt should create one transaction.",
  "Use the price book that was active when the shopper paid.",
];
const consequences = [
  "The discount cap lets the store give away too much.",
  "A shopper after midnight misses the offer until 05:30 IST.",
  "The loyalty rule discounts an already reduced balance.",
  "The zero-price sample takes the place of a paid product.",
  "The category includes both sizes, so a mini can earn the offer.",
  "An import retry could double the reported sale. No payment is processed here.",
  "Pricing the old receipt at today’s price creates a false mismatch.",
];
export function incidentCopy(i: number) {
  return consequences[i];
}
function Metrics({ actual, expected }: { actual: number; expected: number }) {
  const delta = actual - expected;
  return (
    <div className="amounts" aria-label="Discount comparison">
      {["Expected discount", "Actual discount", "Discrepancy"].map(
        (label, i) => (
          <div
            key={label}
            className={i === 2 ? (delta ? "mismatch" : "match") : ""}
          >
            <span>{label}</span>
            <strong key={[expected, actual, delta][i]}>
              {[money(expected), money(actual), signed(delta)][i]}
            </strong>
          </div>
        ),
      )}
    </div>
  );
}
function Products({
  basket,
  original,
  done,
}: {
  basket: Basket;
  original?: Basket;
  done: boolean;
}) {
  const qty = new Map<string, number>();
  for (const i of basket.items) qty.set(i.sku, (qty.get(i.sku) ?? 0) + i.qty);
  const list = Array.from(
    new Set((original ?? basket).items.map((t) => t.sku)),
  );
  const ghosts = list.filter((k) => !qty.has(k));
  if (done && qty.size === 1 && ghosts.length === 2)
    list.splice(
      0,
      list.length,
      ghosts[0],
      Array.from(qty.keys())[0],
      ghosts[1],
    );
  const compact = list.length >= 4;

  return (
    <div
      className={"products " + (done ? "isolated" : "")}
      data-n={qty.size}
      data-many={compact}
      data-cols={list.length}
    >
      {!list.length && <p>Empty basket</p>}
      {list.map((sku) => {
        const n = qty.get(sku) ?? 0;
        return (
          <div
            key={sku}
            data-sku={sku}
            data-qty={n}
            className={"spec " + (!n ? "eliminated" : "")}
            aria-hidden={!n}
          >
            <div className={"objects " + (n === 2 ? "pair" : "")}>
              <Specimen sku={sku} />
              {n === 2 && <Specimen sku={sku} />}
            </div>
            <div className="product-label">
              {n ? (
                <>
                  <b>{n}×</b> {catalog[sku][0]}
                </>
              ) : (
                <span>Removed · {catalog[sku][0]}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
function framesFor(data: Report) {
  const { events } = data;
  const candidates = events.filter((e) => e.kind === "candidate");
  const failure = candidates.find((e) => e.issue);
  const cuts = events.filter((e) => e.kind === "reduce" && e.kept);
  const last = events.find((e) => e.kind === "reproduce");
  const essential = events
    .slice(events.lastIndexOf(cuts.at(-1) ?? failure!) + 1)
    .filter(
      (e) =>
        e.kind === "reduce" &&
        !e.kept &&
        e.issue === null &&
        last &&
        count(e.basket) === count(last.basket) - 1,
    )
    .at(-1);
  const sequence = [
    ...candidates.slice(0, 3).filter((e) => !e.issue),
    ...candidates
      .slice(3)
      .filter((e) => !e.issue)
      .slice(-1),
    ...(failure ? [failure] : []),
    ...cuts,
    ...(essential ? [essential] : []),
    ...(last ? [last] : []),
  ];
  return { sequence, failure };
}
function caption(f: Observation, last: Observation, issue: string) {
  const price = f.actual - f.expected;
  const check = price
    ? "The " + money(Math.abs(price)) + " gap remains."
    : "The same check still fails.";
  if (f.kind === "candidate")
    return f.issue
      ? price
        ? "Failure found. The discounts differ by " +
          money(Math.abs(price)) +
          "."
        : issue + " failed."
      : "Match. Both versions give " + money(f.actual) + " off.";
  if (f.kind === "reproduce")
    return "Repriced the smaller basket. The same failure occurs.";
  if (!f.kept)
    return price
      ? "One fewer unit clears the violation. Keep it."
      : "One fewer unit closes the gap. Put it back to confirm.";
  const previous = last.basket.items.find(
    (x) => x.qty > (f.basket.items.find((y) => y.sku === x.sku)?.qty ?? 0),
  );
  const what = previous
    ? catalog[previous.sku][0]
    : f.operation?.includes("membership")
      ? "Membership"
      : "Competing rule";
  return what + " removed. " + check;
}
function outcome(w: NonNullable<Report["witness"]>) {
  const diff = w.actual.discount - w.expected.discount;
  const items = words(w.b);
  const line = w.b.items[0];
  const basket =
    w.b.items.length === 1 && line.sku === "MANGO" && line.qty === 2
      ? "Two full-size mangoes"
      : items;
  const explain =
    diff > 0
      ? "The discount is " +
        money(w.actual.discount) +
        " instead of " +
        money(w.expected.discount) +
        "."
      : diff < 0
        ? "The discount falls short by " + money(-diff) + "."
        : "Both versions give the same discount. Check the configured limit.";
  return (
    <>
      <h2>
        {basket}
        {w.b.items.length === 1 && line.sku === "MANGO" && line.qty === 2
          ? " are enough."
          : ""}
      </h2>
      <p>
        {explain}{" "}
        {diff !== 0 && (
          <>
            The shopper pays <b>{money(w.actual.total)}</b> instead of{" "}
            <b>{money(w.expected.total)}</b>.
          </>
        )}
      </p>
    </>
  );
}
function sourceLines(p: Program, other: Program) {
  const code = p.rules
    .map((r) => r.source)
    .join("\n")
    .split("\n");
  const compare = new Set(
    other.rules.flatMap((r) => r.source.split("\n")).map((l) => l.trim()),
  );
  return (
    <pre>
      {code.map((l, i) => (
        <span
          key={i}
          className={
            !compare.has(l.trim()) && !l.trim().startsWith("version:")
              ? "difference"
              : ""
          }
        >
          {l + "\n"}
        </span>
      ))}
    </pre>
  );
}
function ProofSteps({ data }: { data: Report }) {
  const w = data.witness!;
  const smaller = data.events
    .filter(
      (f) =>
        f.kind === "reduce" &&
        !f.kept &&
        !f.issue &&
        count(f.basket) === count(w.b) - 1,
    )
    .at(-1);
  const first = data.events.find((f) => f.kind === "candidate" && f.issue)!;
  const cuts = data.events.filter((f) => f.kind === "reduce" && f.kept);
  const removed = cuts.map((f) => {
    const op = f.operation ?? "";
    const id = op.split(" ")[0];
    return Object.hasOwn(catalog, id)
      ? catalog[id][0] + (op.endsWith("→ 0") ? "" : " (fewer units)")
      : op
          .replace("Remove membership", "Membership")
          .replace("Remove rule ", "");
  });
  const list = [
    [
      "Generate & compare",
      "Basket " + first.trial + " failed",
      words(first.basket) +
        ". Current and reference rules gave " +
        money(first.actual) +
        " and " +
        money(first.expected) +
        " off.",
    ],
    [
      "Remove & retest",
      cuts.length + " changes kept",
      removed.length
        ? removed.join(", ") +
          ". After each change, the same kind of error survived."
        : "No single reduction preserved the failure.",
    ],
    [
      "Check the boundary",
      words(w.b),
      smaller
        ? "Removing one more unit made both discounts " +
          money(smaller.actual) +
          ". The engine put it back and reproduced the error."
        : "No further quantity reduction preserved this failure. The engine rechecked the final basket.",
    ],
  ];
  return (
    <div className="steps-proof">
      {list.map(([label, title, text], i) => (
        <div key={label}>
          <label>
            0{i + 1} / {label}
          </label>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
      ))}
    </div>
  );
}
function Flow({
  data,
  inspect,
  download,
}: {
  data: Report;
  inspect: Properties["inspect"];
  download: Properties["download"];
}) {
  const w = data.witness!;
  const ref = compile(data.spec.reference);
  return (
    <section className="proof">
      <div className="proof-lead">
        <div>{outcome(w)}</div>
        <div className="proof-actions">
          <button onClick={() => inspect(data, 3)}>
            <GitCompareArrows /> Compare policies
          </button>
          <button onClick={() => inspect(data, 0)}>
            Edit this basket <ArrowUpRight />
          </button>
        </div>
      </div>
      <ProofSteps data={data} />
      <details className="ledger">
        <summary>
          <ChevronDown /> Inspect execution evidence
        </summary>
        <div className="actions">
          <button onClick={() => inspect(data, 1)}>
            <FileCode2 /> Open source
          </button>
          <button
            onClick={() =>
              download("promoproof-" + w.id.slice(0, 8) + ".json", data)
            }
          >
            <Download /> Save evidence
          </button>
        </div>
        <p>
          Browser search · seed {data.spec.seed} · budget {data.spec.limit} ·{" "}
          {w.b.store} · {w.b.region} · {w.b.at} ·{" "}
          {w.b.member ? "Member" : "Guest"} · price book {w.b.book}
        </p>
        <p className="hash">Witness {w.id}</p>
        <div className="grid">
          <div>
            <b>Current policy · {money(w.actual.discount)} off</b>
            {sourceLines(w.p, ref)}
            <Trace result={w.actual} program={w.p} />
          </div>
          <div>
            <b>Reference policy · {money(w.expected.discount)} off</b>
            {sourceLines(ref, w.p)}
            <Trace result={w.expected} program={ref} />
          </div>
        </div>
        <h3>Recorded evaluations</h3>
        <p>
          First 12 candidates, first failure, every reduction attempt and the
          final check. The search stops at the first violation.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {["Test", "Products", "Expected", "Actual", "Decision"].map(
                  (x) => (
                    <th key={x}>{x}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.events.map((f, i) => (
                <tr key={i}>
                  <td>
                    {f.operation ??
                      (f.kind === "candidate"
                        ? "Candidate " + f.trial
                        : "Reproduce")}
                  </td>
                  <td>{words(f.basket)}</td>
                  <td>{money(f.expected)}</td>
                  <td>{money(f.actual)}</td>
                  <td>
                    {f.kind === "reduce"
                      ? f.kept
                        ? "Remove"
                        : "Retain"
                      : (f.issue ?? "Match")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
export function Discovery({
  cases,
  index,
  spec,
  load,
  go,
  actual,
  expected,
  error,
  inspect,
  download,
}: Properties) {
  const [fix, setFix] = useState<{
    report: Report;
    discount: number;
    ms: number;
  }>();
  const [fixing, setFixing] = useState(false);
  const [result, setResult] = useState<{ data: Report; ms: number }>();
  const [frame, setFrame] = useState(-1),
    [playing, setPlaying] = useState(false),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const data = result?.data;
  const { sequence, failure: found } = useMemo(
    () => (data ? framesFor(data) : { sequence: [], failure: undefined }),
    [data],
  );
  const done = !!result && frame >= sequence.length;
  const f = sequence[frame];
  const sample = cases[index];
  const standard =
    spec.source === sample.source &&
    spec.reference === sample.reference &&
    JSON.stringify(spec.initial) === JSON.stringify(sample.initial) &&
    spec.ceiling === undefined;
  const w = data?.witness;
  const replay = !!result && !done;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  useInspectionMotion(stage, frame, f, playing, !!result, done, !!fix, () =>
    setFrame((v) => v + 1),
  );
  async function start() {
    setFix(undefined);
    setBusy(true);
    setFailure("");
    setResult(undefined);
    setPlaying(false);
    try {
      const start = performance.now();
      const data = await search({ ...spec, guided: true });
      const ms = performance.now() - start;
      setResult({ data, ms });
      setFrame(
        reduced() || !data.witness ? framesFor(data).sequence.length : -1,
      );
      setPlaying(!reduced());
      if (
        stage.current &&
        (stage.current.getBoundingClientRect().bottom > innerHeight - 10 ||
          stage.current.getBoundingClientRect().top < 0)
      )
        stage.current.scrollIntoView({
          block: "center",
          behavior: reduced() ? "instant" : "smooth",
        });
    } catch (e) {
      setFailure(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function verifyRepair() {
    if (!w) return;
    setFixing(true);
    try {
      const before = performance.now();
      const discount = evaluate(compile(spec.reference), w.b).discount;
      // For the voucher also assert an independent transaction-level ceiling.
      const report = await search({
        ...spec,
        guided: true,
        source: spec.reference,
        ...(standard && index === 0
          ? { ceiling: compile(spec.reference).rules[0].cap }
          : {}),
      });
      setFix({ report, discount, ms: performance.now() - before });
    } catch (err) {
      setFailure(String(err));
    } finally {
      setFixing(false);
    }
  }
  const initial = spec.initial;
  const repaired = !!fix && done;
  const basket = done ? (w?.b ?? initial) : (f?.basket ?? initial);
  const step = done
    ? "Result"
    : !result
      ? "Sample basket"
      : frame === -1
        ? "Read rules"
        : f.kind === "candidate"
          ? "Candidate " + pad(f.trial)
          : f.kind === "reduce"
            ? "Remove & retest"
            : "Reproduce";
  const a = repaired
    ? fix.discount
    : done
      ? (w?.actual.discount ?? actual?.discount)
      : (f?.actual ?? actual?.discount);
  const e = done
    ? (w?.expected.discount ?? expected?.discount)
    : (f?.expected ?? expected?.discount);
  const gap = (a ?? 0) - (e ?? 0);
  const city =
    basket.store === "BOM"
      ? "Mumbai"
      : basket.store === "BLR"
        ? "Bengaluru"
        : basket.store;
  const effect =
    gap > 0
      ? "The store gives away " + money(gap) + " too much."
      : gap < 0
        ? "The shopper overpays by " + money(-gap) + "."
        : "The discount limit is exceeded.";
  const text = repaired
    ? fix.report.witness
      ? "A configured check still fails after the change."
      : "The reference rule gives " +
        money(fix.discount) +
        " off. No failure in " +
        fix.report.explored +
        " samples."
    : !result
      ? standard
        ? rules[index]
        : "Test the open policy against the reference in Compare."
      : done
        ? w
          ? effect +
            " " +
            (standard && index === 0
              ? "The cap is " +
                simple(w.p.rules[0].cap) +
                " instead of " +
                simple(compile(spec.reference).rules[0].cap) +
                "."
              : "The remaining basket still fails.")
          : "No failure in " +
            data!.explored +
            " samples. Other checkouts may still fail."
        : frame === -1
          ? standard && index === 0
            ? "Both rules require two mangoes. The caps differ at " +
              simple(compile(spec.source).rules[0].cap) +
              " and " +
              simple(compile(spec.reference).rules[0].cap) +
              "."
            : "Compiled both versions into rules the checkout can run."
          : caption(f, sequence[frame - 1] ?? f, w?.issue ?? "");
  const phase =
    frame === -1
      ? 0
      : f?.kind === "candidate"
        ? f.issue
          ? 2
          : 1
        : f?.kind === "reduce"
          ? 3
          : 4;
  const next = (i: number) => {
    load(i);
    if (i >= 5) go(2);
  };
  const prefix = standard ? names[index] : "Custom checkout";
  const incident = repaired
    ? fix.report.witness
      ? "The correction still fails a check."
      : "The corrected checkout matches."
    : standard && index === 0 && actual && expected
      ? "A " +
        simple(expected.discount) +
        " promotion pays out " +
        simple(actual.discount) +
        "."
      : prefix;
  return (
    <div className="demo">
      <div className="mission">
        <h1>
          Find the checkout that <em>breaks</em> your promotion.
        </h1>
        <p>
          Automatically discover, reproduce and explain hidden errors in retail
          promotion logic.
        </p>
      </div>
      <div ref={stage} className="demostage">
        <div className="brief">
          <div>
            <div className="choose">
              <span>
                {index < 5 ? "Incident " + pad(index + 1) : "Receipt case"}
              </span>
              <b>/</b>
              <div>
                {sample.title}
                <ChevronDown />
                <select
                  aria-label="Choose incident"
                  value={index}
                  disabled={busy}
                  onChange={(ev) => next(+ev.target.value)}
                >
                  {cases.map((c, i) => (
                    <option value={i} key={i}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <h2>{incident}</h2>
          </div>
          {a !== undefined && e !== undefined && (
            <Metrics actual={a} expected={e} />
          )}
        </div>
        {error || failure ? (
          <div role="alert">
            {error || failure}
            <button onClick={() => go(1)}>Review source</button>
            <button onClick={() => load(index)}>Restore incident</button>
          </div>
        ) : (
          <div className={"instrument " + (done ? "finished" : "")}>
            <div className="surface">
              <div className="instrument-line">
                <span>
                  <ScanLine />
                  {repaired
                    ? "Corrected basket"
                    : done && w
                      ? "Minimal failing basket"
                      : step}
                </span>
                <span>
                  {replay
                    ? "Evidence replay"
                    : count(basket) +
                      (count(basket) === 1 ? " unit · " : " units · ") +
                      city}
                </span>
              </div>
              {replay ? (
                <div className="phase">
                  {[
                    "Read rules",
                    "Generate",
                    "Compare",
                    "Reduce",
                    "Confirm",
                  ].map((x, i) => (
                    <span
                      key={x}
                      className={phase === i ? "now" : i < phase ? "past" : ""}
                    >
                      {x}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="ticks" />
              )}
              <Products
                basket={basket}
                original={
                  done || f?.kind === "reduce" || f?.kind === "reproduce"
                    ? found?.basket
                    : undefined
                }
                done={!!w && done}
              />
              {replay && f?.kind === "candidate" && (
                <div className="beam" key={frame} />
              )}
              <div className={"brackets " + (done && w ? "lock" : "")}>
                <i />
                <i />
                <i />
                <i />
              </div>
              <div
                className={"readout " + (replay && f?.issue ? "flag" : "")}
                role="status"
                aria-live="polite"
              >
                {text}
              </div>
            </div>
            <div className="controls">
              {!result ? (
                <>
                  <div className="promise">
                    <SquareStack />
                    Test baskets, then remove items one by one to isolate the
                    error.
                  </div>
                  <button className="find" disabled={busy} onClick={start}>
                    {busy
                      ? "Checking baskets…"
                      : "Find the failing transaction"}{" "}
                    <ArrowRight />
                  </button>
                </>
              ) : replay ? (
                <>
                  <div className="player">
                    <button
                      aria-label={playing ? "Pause replay" : "Resume replay"}
                      onClick={() => setPlaying(!playing)}
                    >
                      {playing ? <Pause /> : <Play />}
                    </button>
                    <button
                      aria-label="Previous event"
                      disabled={frame < 0}
                      onClick={() => {
                        setPlaying(false);
                        setFrame(frame - 1);
                      }}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      aria-label="Next event"
                      onClick={() => {
                        setPlaying(false);
                        setFrame(frame + 1);
                      }}
                    >
                      <ChevronRight />
                    </button>
                    <span>
                      {pad(frame + 2)} / {pad(sequence.length + 1)}
                    </span>
                  </div>
                  <div className="segments">
                    {[-1, ...sequence.map((_, i) => i)].map((i) => (
                      <button
                        key={i}
                        aria-label={"Event " + (i + 2)}
                        onClick={() => {
                          setPlaying(false);
                          setFrame(i);
                        }}
                        className={i <= frame ? "seen" : ""}
                      />
                    ))}
                  </div>
                  <button onClick={() => setFrame(sequence.length)}>
                    Skip to result <SkipForward />
                  </button>
                </>
              ) : (
                <>
                  <div className="run-stats">
                    <span>{(fix?.report ?? data!).explored} tested</span>
                    <span>
                      {(fix?.report ?? data!).witness
                        ? "1 failure"
                        : "0 failures"}
                    </span>
                    <span>{(fix?.ms ?? result.ms).toFixed(2)} ms search</span>
                    <span>Seed {spec.seed}</span>
                  </div>
                  <div className="player">
                    {w && (
                      <button
                        disabled={fixing}
                        onClick={() => {
                          setFix(undefined);
                          setFrame(-1);
                          setPlaying(!reduced());
                        }}
                      >
                        <Play /> Replay
                      </button>
                    )}
                    {w && !fix ? (
                      <button
                        className="repair"
                        disabled={fixing}
                        onClick={verifyRepair}
                      >
                        {fixing ? "Testing…" : "Test corrected rule"}{" "}
                        <ArrowRight />
                      </button>
                    ) : (
                      <button onClick={start}>
                        <RotateCcw /> Run again
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {replay && (
        <div className="timing">
          Recorded events · {result.ms.toFixed(2)} ms computation · playback
          slowed for inspection
        </div>
      )}
      {repaired && w && (
        <div className="fix-result" role="status">
          <strong>
            {fix.report.witness ? "A check still fails" : "Correction tested"}
          </strong>{" "}
          · We ran the reference policy with seed {spec.seed} and checked the
          pricing invariants
          {standard && index === 0
            ? " plus a separate " +
              money(fix.report.spec.ceiling!) +
              " limit on the entire discount"
            : ""}
          . These results cover the sampled baskets only.
          <h3>Original finding</h3>
        </div>
      )}
      {done && w && <Flow data={data!} inspect={inspect} download={download} />}
      {done && data && !w && (
        <p>
          Sampled quantities, stores, member states and time boundaries with a
          budget of {spec.limit}. The displayed basket is your starting input.
        </p>
      )}
      <div className="demo-links">
        <button onClick={() => go(0)}>
          <Terminal /> Investigate checkout <ArrowUpRight />
        </button>
        <button onClick={() => go(4)}>
          Browse incidents <ArrowRight />
        </button>
      </div>
    </div>
  );
}
