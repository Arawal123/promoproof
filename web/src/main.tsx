import { useState, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  FlaskConical,
  CodeXml,
  ReceiptText,
  GitCompareArrows,
  BookOpen,
  Network,
  ShoppingBasket,
  Plus,
  Minus,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ScanSearch,
  SlidersHorizontal,
  ArrowRight,
  ArrowUpRight,
  Check,
  Play,
  Download,
  Trash2,
  MapPin,
  Clock3,
  Layers3,
  UserRound,
  TriangleAlert,
} from "lucide-react";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import "./instrument.css";
import { Discovery, incidentCopy, rules } from "./discovery";
import { Architecture } from "./architecture";
import { type Basket, catalog, unit, compile, evaluate } from "./engine";
import { search, type Report, type Config } from "./search";
import { sample, reconcile } from "./receipts";
import { Product } from "./art";
import { Code, Summary, Trace, money, describe } from "./components";
import { Connection } from "./connected";
const cases = Object.entries(
  import.meta.glob<{
    title: string;
    story: string;
    fix: string;
    source: string;
    reference: string;
    initial: Basket;
  }>("../../scenarios/*.json", { eager: true, import: "default" }),
)
  .sort()
  .map(([, x]) => x);
const repo = "https://github.com/Arawal123/promoproof";
const pages = [
  "Investigate",
  "Compiler",
  "Receipts",
  "Compare",
  "Incidents",
  "System",
  "Lab",
];
const titles = [
  "Counterexample Lab",
  "PPL Compiler Studio",
  "Checkout Microscope",
  "Policy Time Machine",
  "Incident Atlas",
  "System architecture",
];
const icons = [
  FlaskConical,
  CodeXml,
  ReceiptText,
  GitCompareArrows,
  BookOpen,
  Network,
];
const go = (i: number) => {
  location.hash = pages[i].toLowerCase();
  window.scrollTo(0, 0);
};
const page = () => {
  const v = pages.findIndex((k) => k.toLowerCase() === location.hash.slice(1));
  return v < 0 ? 6 : v;
};
function attempt<T>(fn: () => T) {
  try {
    return { value: fn(), error: "" };
  } catch (e) {
    return { value: undefined, error: (e as Error).message };
  }
}
function exportFile(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
      { type: typeof data === "string" ? "text/csv" : "application/json" },
    ),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function App() {
  useEffect(() => {
    const close = (e: Event) => {
      document.querySelectorAll("nav details[open]").forEach((d) => {
        if (!d.contains(e.target as Node) || (e.target as Element).closest("a"))
          d.removeAttribute("open");
      });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape")
        document.querySelectorAll("nav details[open]").forEach((d) => {
          d.removeAttribute("open");
          d.querySelector("summary")?.focus();
        });
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", key);
    };
  }, []);
  const [view, V] = useState(page),
    [index, I] = useState(0),
    [source, S] = useState(cases[0].source),
    [reference, R] = useState(cases[0].reference),
    [b, B] = useState<Basket>(cases[0].initial);
  const [limit, L] = useState(500),
    [seed, Z] = useState(73),
    [ceiling, C] = useState(""),
    [report, F] = useState<Report>(),
    [progress, P] = useState(-1),
    [saved, H] = useState<Config>(),
    [open, O] = useState(false),
    [settings, G] = useState(false);
  const [csv, T] = useState(sample(0, "lab-v1")),
    [pid, D] = useState("lab-v1"),
    [online, N] = useState(false),
    [note, A] = useState(""),
    [recorded, W] = useState("");
  const item = cases[index];
  useEffect(() => {
    const change = () => {
      V(page());
      window.scrollTo(0, 0);
      A("");
      O(false);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const program = useMemo(() => attempt(() => compile(source)), [source]),
    ref = useMemo(() => attempt(() => compile(reference)), [reference]);
  const p = program.value,
    q = ref.value,
    r = p && evaluate(p, b),
    expected = q && evaluate(q, b);
  const receipts = useMemo(
    () => attempt(() => (p ? reconcile(recorded, pid, p) : [])),
    [recorded, pid, p],
  );
  const spec: Config = {
    source,
    reference,
    initial: b,
    limit,
    seed,
    ...(ceiling !== "" ? { ceiling: Math.round(Number(ceiling) * 100) } : {}),
  };
  function load(n: number) {
    I(n);
    const c = cases[n];
    S(c.source);
    R(c.reference);
    B(c.initial);
    F(undefined);
    T(sample(n, pid));
    W("");
    A("");
    O(false);
    C("");
    G(false);
  }
  function change(next: Partial<Basket>) {
    B({ ...b, ...next });
    F(undefined);
    A("");
  }
  function quantity(sku: string, n: number) {
    const items = b.items.filter((l) => l.sku !== sku);
    if (n > 0)
      items.splice(
        Math.max(
          0,
          b.items.findIndex((l) => l.sku === sku),
        ),
        0,
        { sku, qty: n },
      );
    if (items.reduce((s, i) => s + i.qty, 0) > 100) {
      A("Maximum 100 units");
      return;
    }
    change({ items });
    O(false);
  }
  async function run(cfg = spec) {
    P(0);
    F(undefined);
    A("");
    try {
      const data = await search(cfg, P);
      F(data);
      if (data.witness) H(cfg);
      setTimeout(
        () =>
          document
            .querySelector("#evidence")
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
        50,
      );
    } catch (e) {
      A(String(e));
    } finally {
      P(-1);
    }
  }
  const edit = (s: string) => {
    S(s);
    F(undefined);
    A("");
  };
  const code = <Code source={source} change={edit} error={program.error} />;
  const w = report?.witness;
  const num = b.items.reduce((s, i) => s + i.qty, 0);
  const ctx = (
    <div className="context">
      <label>
        <MapPin />
        <select
          aria-label="Store"
          value={b.store}
          onChange={(e) =>
            change({
              store: e.target.value,
              region: e.target.value === "BOM" ? "IN-MH" : "IN-KA",
            })
          }
        >
          <option value="BOM">Mumbai · IN-MH</option>
          <option value="BLR">Bengaluru · IN-KA</option>
        </select>
      </label>
      <label>
        <Clock3 />
        <input
          aria-label="Store time"
          type="datetime-local"
          step="1"
          value={new Date(Date.parse(b.at) + 19800000)
            .toISOString()
            .slice(0, 19)}
          onChange={(e) => {
            if (e.target.value)
              change({ at: new Date(e.target.value + "+05:30").toISOString() });
          }}
        />{" "}
        IST
      </label>
      <label>
        <Layers3 />
        <select
          aria-label="Price book"
          value={b.book}
          onChange={(e) => change({ book: e.target.value })}
        >
          <option value="v1">Book v1</option>
          <option value="v2">Book v2</option>
        </select>
      </label>
      <label>
        <UserRound />
        Member{" "}
        <input
          type="checkbox"
          checked={b.member}
          onChange={(e) => change({ member: e.target.checked })}
        />
      </label>
    </div>
  );
  return (
    <>
      <header>
        <div className="wrap top">
          <a href="#lab" className="brand">
            <img src="./mark.svg" alt="" />
            PromoProof
          </a>
          <nav aria-label="Main">
            <a href="#lab" className={view === 6 ? "active" : ""}>
              Discovery
            </a>
            <a href="#incidents" className={view === 4 ? "active" : ""}>
              Incidents
            </a>
            <details key={"i" + view}>
              <summary className={[0, 2, 3].includes(view) ? "active" : ""}>
                Investigate <ChevronDown />
              </summary>
              <div>
                {[0, 3, 2].map((i) => (
                  <a key={i} href={"#" + pages[i].toLowerCase()}>
                    {["Basket & trace", "", "Receipts", "Compare"][i]}
                  </a>
                ))}
              </div>
            </details>
            <details key={"e" + view}>
              <summary className={[1, 5].includes(view) ? "active" : ""}>
                Engineering <ChevronDown />
              </summary>
              <div>
                <a href="#compiler">Compiler</a>
                <a href="#system">System</a>
                <a href={repo + "/actions"}>GitHub Actions ↗</a>
              </div>
            </details>
          </nav>
          <a href="#system" className="status">
            <i />
            {online ? "API online" : "Browser mode"}
          </a>
          <a className="github" aria-label="GitHub repository" href={repo}>
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
              <path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.7.4-1.2.7-1.5-2.6-.3-5.4-1.3-5.4-5.8 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.6 11.6 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.2 0 4.5-2.8 5.5-5.4 5.8.4.4.8 1.1.8 2.2v3.1c0 .3.2.7.8.6A11.7 11.7 0 0 0 12 .6Z" />
            </svg>
          </a>
        </div>
      </header>
      <main className="wrap">
        {view === 6 ? (
          <Discovery
            key={index + "-" + JSON.stringify(spec)}
            cases={cases}
            index={index}
            spec={spec}
            load={load}
            go={go}
            actual={r}
            expected={expected}
            error={program.error || ref.error}
            download={exportFile}
            inspect={(record, destination) => {
              const w = record.witness!;
              B(w.b);
              S(w.p.rules.map((r) => r.source).join("\n"));
              R(record.spec.reference);
              F(record);
              H(record.spec);
              go(destination);
            }}
          />
        ) : (
          <div className="intro">
            <div>
              <div className="eyebrow">
                <span />{" "}
                {view === 0
                  ? "INTERACTIVE WORKBENCH"
                  : "PROMOPROOF / 0" + (view + 1)}
              </div>
              <h1>{titles[view]}</h1>
              <p>
                {
                  [
                    "Find the smallest basket that breaks a promotion rule.",
                    "Edit the source and inspect its normalized rules.",
                    "Check observed totals against historical prices and the current policy.",
                    "Price the same basket under two versions.",
                    "Six checkout incidents, with reproducible synthetic inputs.",
                    "Inspect the calculation path or connect your own API.",
                  ][view]
                }
              </p>
            </div>
            {view < 4 && (
              <div className="scenario">
                <label>Scenario</label>
                <div>
                  <BookOpen />
                  <select
                    aria-label="Scenario"
                    value={index}
                    onChange={(e) => load(+e.target.value)}
                  >
                    {cases.map((c, i) => (
                      <option key={i} value={i}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
              </div>
            )}
          </div>
        )}
        {note && (
          <div className="notice" role="status">
            {note}
          </div>
        )}
        {view === 0 && (
          <>
            <div className="grid lab">
              <section className="card left">
                <div className="heading">
                  <CodeXml /> Promotion policy{" "}
                  <button className="link" onClick={() => go(1)}>
                    Open studio <ArrowUpRight />
                  </button>
                </div>
                <div className="inner">
                  <p className="story">
                    {source === item.source
                      ? item.story
                      : "Custom policy · inspect the resulting checkout below."}
                  </p>
                  {code}
                  <div className="search">
                    <button
                      className="primary"
                      disabled={!p || !q || progress >= 0}
                      onClick={() => run()}
                    >
                      <ScanSearch />
                      {progress < 0
                        ? "Find a Breaking Basket"
                        : "Searching " + progress + " / " + limit}
                    </button>
                    <button
                      aria-label="Search settings"
                      aria-expanded={settings}
                      onClick={() => G(!settings)}
                    >
                      <SlidersHorizontal />
                    </button>
                  </div>
                  {settings && (
                    <div className="fields">
                      <label>
                        Budget
                        <select
                          value={limit}
                          onChange={(e) => L(+e.target.value)}
                        >
                          {[100, 500, 1000, 5000].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Seed
                        <input
                          type="number"
                          value={seed}
                          onChange={(e) => Z(Math.trunc(+e.target.value))}
                        />
                      </label>
                      <label>
                        Max discount ₹
                        <input
                          type="number"
                          min="0"
                          placeholder="Optional"
                          value={ceiling}
                          onChange={(e) => C(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                  <div className="micro">
                    Up to {limit.toLocaleString()} scenarios <b>·</b> Seed{" "}
                    {seed} <b>·</b>{" "}
                    <button className="link" onClick={() => go(3)}>
                      View reference
                    </button>
                  </div>
                  {!q && <p>Fix the reference in Compare. {ref.error}</p>}
                </div>
              </section>
              <section className="card right">
                <div className="heading">
                  <ShoppingBasket /> Test basket{" "}
                  <span className="count">{num} units</span>
                  <button
                    className="link"
                    onClick={() => {
                      B(item.initial);
                      O(false);
                      F(undefined);
                      A("Basket reset to scenario inputs.");
                    }}
                  >
                    <RotateCcw /> Reset
                  </button>
                </div>
                <div className="inner">
                  <div className="line labels">
                    <span>PRODUCT</span>
                    <span>QTY</span>
                    <span>AMOUNT</span>
                  </div>
                  {b.items.map(({ sku, qty }) => (
                    <div className="line" key={sku}>
                      <div className={"product " + sku}>
                        <Product sku={sku} />
                        <div>
                          {catalog[sku][0]}
                          <small>{money(unit(sku, b.book))} each</small>
                        </div>
                      </div>
                      <div className="step">
                        <button
                          aria-label={"Decrease " + sku}
                          onClick={() => quantity(sku, qty - 1)}
                        >
                          {qty === 1 ? <Trash2 /> : <Minus />}
                        </button>
                        {qty}
                        <button
                          aria-label={"Increase " + sku}
                          onClick={() => quantity(sku, qty + 1)}
                        >
                          <Plus />
                        </button>
                      </div>
                      <strong>{money(qty * unit(sku, b.book))}</strong>
                    </div>
                  ))}
                  <button className="add" onClick={() => O(!open)}>
                    <Plus /> {open ? "Close catalog" : "Add item"}
                  </button>
                  {open && (
                    <div className="catalog">
                      {Object.keys(catalog).map((sku) => (
                        <button
                          key={sku}
                          onClick={() =>
                            quantity(
                              sku,
                              (b.items.find((i) => i.sku === sku)?.qty ?? 0) +
                                1,
                            )
                          }
                        >
                          <Product sku={sku} />
                          {catalog[sku][0]} · {money(unit(sku, b.book))}
                        </button>
                      ))}
                    </div>
                  )}
                  {r ? (
                    <Summary r={r} />
                  ) : (
                    <p>Fix compiler errors to calculate a total.</p>
                  )}
                </div>
              </section>
            </div>
            {ctx}
            {report && (
              <section id="evidence" className="card pad">
                <div className="eyebrow">
                  {report.explored} / {report.spec.limit} scenarios · seed{" "}
                  {report.spec.seed}
                </div>
                {w ? (
                  <>
                    <h2>
                      <TriangleAlert /> {w.issue} ·{" "}
                      {money(Math.abs(w.actual.total - w.expected.total))}{" "}
                      difference
                    </h2>
                    <p>
                      Locally reduced witness ·{" "}
                      {w.b.items
                        .map((i) => i.qty + " × " + catalog[i.sku][0])
                        .join(", ") || "Empty basket"}{" "}
                      · {w.b.store} · {w.b.at} ·{" "}
                      {w.b.member ? "Member" : "Guest"}
                    </p>
                    <p>
                      Calculated <strong>{money(w.actual.total)}</strong> ·
                      Reference <strong>{money(w.expected.total)}</strong>{" "}
                      {w.issue === "Discount limit" &&
                        "· Limit " + money(report.spec.ceiling!)}
                    </p>
                    <p>
                      {w.history.join(" · ") || "No further reductions found."}
                    </p>
                    <div className="actions">
                      <button
                        onClick={() => {
                          B(w.b);
                          S(w.p.rules.map((r) => r.source).join("\n"));
                          go(3);
                        }}
                      >
                        Compare witness <ArrowRight />
                      </button>
                      <button
                        onClick={() => exportFile("witness.json", report)}
                      >
                        <Download /> Evidence
                      </button>
                    </div>
                    <p className="hash">ID {w.id}</p>
                    <Trace result={w.actual} program={w.p} />
                  </>
                ) : (
                  <>
                    <h2>No violation in {report.explored} samples</h2>
                    <p>
                      Only the sampled baskets, store settings, membership
                      states and time boundaries were checked. This result gives
                      no guarantee for other inputs.
                    </p>
                  </>
                )}
              </section>
            )}
            <div className="actions">
              {saved && (
                <button
                  onClick={() => {
                    S(saved.source);
                    R(saved.reference);
                    B(saved.initial);
                    L(saved.limit);
                    Z(saved.seed);
                    C(
                      saved.ceiling === undefined
                        ? ""
                        : String(saved.ceiling / 100),
                    );
                    run(saved);
                  }}
                >
                  <RotateCcw /> Replay last failure
                </button>
              )}
              {index >= 5 && (
                <button onClick={() => go(2)}>
                  Investigate in Receipts <ArrowRight />
                </button>
              )}
            </div>
            {r && p && <Trace result={r} program={p} />}
          </>
        )}
        {view === 1 && (
          <>
            <div className="grid">
              <section className="card pad">
                <h2>Source editor</h2>
                {code}
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() =>
                      A(
                        p
                          ? "Compiled " +
                              p.rules.length +
                              " rule(s) · PPL IR v1"
                          : program.error,
                      )
                    }
                  >
                    Compile
                  </button>
                  <button disabled={!p} onClick={() => go(0)}>
                    <Play /> Evaluate basket
                  </button>
                  <button onClick={() => load(index)}>Restore sample</button>
                </div>
                <p>Catalog · {Object.keys(catalog).join(", ")}</p>
                <a href={repo + "/blob/main/docs/language.md"}>PPL grammar ↗</a>
              </section>
              <section className="card pad">
                <h2>Intermediate representation</h2>
                {p?.warnings.map((t) => (
                  <p key={t}>{t}</p>
                ))}
                <pre>{p ? JSON.stringify(p, null, 2) : program.error}</pre>
              </section>
            </div>
            {r && p && <Trace result={r} program={p} />}
          </>
        )}
        {view === 2 && (
          <section className="card pad">
            <h2>Receipt reconciliation</h2>
            <p>
              Sample rows are synthetic. Use anonymous IDs and integer paise.
              Browser mode binds the ID below to the open policy. CSV stays in
              memory.
            </p>
            <div className="fields">
              <label>
                Policy ID
                <input
                  value={pid}
                  onChange={(e) => {
                    D(e.target.value);
                    W("");
                  }}
                />
              </label>
              <label>
                Import CSV
                <input
                  type="file"
                  accept=".csv"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      if (f.size > 256000) {
                        A("Maximum 256 KB");
                        return;
                      }
                      T(await f.text());
                      W("");
                    }
                  }}
                />
              </label>
            </div>
            <textarea
              className="csv"
              aria-label="Receipt CSV"
              value={csv}
              onChange={(e) => {
                T(e.target.value);
                W("");
              }}
            />
            <div className="actions">
              <button className="primary" disabled={!p} onClick={() => W(csv)}>
                Reconcile receipts
              </button>
              <button
                onClick={() => {
                  T(sample(index, pid));
                  W("");
                }}
              >
                Load synthetic sample
              </button>
              <button
                onClick={() => exportFile("sample.csv", sample(index, pid))}
              >
                Download sample
              </button>
            </div>
            {recorded && (
              <>
                {receipts.error && <p role="alert">{receipts.error}</p>}
                {receipts.value?.map((row, i) => (
                  <details key={i}>
                    <summary>
                      <ChevronDown />
                      {row.id} · {row.category}
                      <small>{money(row.delta)} difference</small>
                    </summary>
                    <p>
                      Recorded {money(row.actual)} · Expected{" "}
                      {money(row.expected.total)} ({row.b.book}) · Submitted
                      book would yield {money(row.reported.total)}.
                    </p>
                    {p && <Trace result={row.expected} program={p} />}
                  </details>
                ))}
                {receipts.value && (
                  <button
                    onClick={() => exportFile("audit.json", receipts.value)}
                  >
                    Export audit JSON
                  </button>
                )}
              </>
            )}
          </section>
        )}
        {view === 3 && (
          <>
            <div className="grid">
              {[p, q].map((pr, i) => (
                <section className="card pad" key={i}>
                  <h2>{i ? "Reference policy" : "Current policy"}</h2>
                  {i ? (
                    <Code
                      source={reference}
                      label="Reference source"
                      change={(s) => {
                        R(s);
                        F(undefined);
                      }}
                      error={ref.error}
                    />
                  ) : (
                    code
                  )}
                  {pr && (
                    <>
                      <p>{pr.rules.map(describe).join(" · ")}</p>
                      <Summary r={evaluate(pr, b)} />
                      <Trace program={pr} result={evaluate(pr, b)} />
                    </>
                  )}
                </section>
              ))}
            </div>
            {r && expected && p && q && (
              <section className="card pad">
                <h2>Checkout change · {money(expected.total - r.total)}</h2>
                <p>
                  Changed rules ·{" "}
                  {[
                    ...new Set(
                      [...p.rules, ...q.rules]
                        .filter(
                          (rule) =>
                            !p.rules.some((x) => x.hash === rule.hash) ||
                            !q.rules.some((x) => x.hash === rule.hash),
                        )
                        .map((rule) => rule.name),
                    ),
                  ].join(", ") || "None"}
                </p>
                <p>{item.fix}</p>
                {recorded && receipts.value && (
                  <p>
                    {
                      receipts.value.filter(
                        (row) =>
                          row.expected.total !== evaluate(q, row.b).total,
                      ).length
                    }{" "}
                    imported rows affected ·{" "}
                    {
                      receipts.value.filter(
                        (row) =>
                          row.delta !== 0 &&
                          row.actual === evaluate(q, row.b).total,
                      ).length
                    }{" "}
                    mismatches resolved ·{" "}
                    {
                      receipts.value.filter(
                        (row) =>
                          row.delta === 0 &&
                          row.actual !== evaluate(q, row.b).total,
                      ).length
                    }{" "}
                    newly mismatched
                  </p>
                )}
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => {
                      edit(reference);
                      go(0);
                    }}
                  >
                    Use reference in lab
                  </button>
                  <button onClick={() => go(0)}>Back to lab</button>
                </div>
              </section>
            )}
            {ctx}
          </>
        )}
        {view === 4 && (
          <div className="grid atlas">
            {cases.slice(1).map((incident, i) => (
              <section key={i} className="card pad">
                <div className="eyebrow">INCIDENT 0{i + 1}</div>
                <h2>{incident.title}</h2>
                <p>{rules[i + 1]}</p>
                <p>{incidentCopy(i + 1)}</p>
                <details>
                  <summary>
                    <ChevronDown /> Cause and correction
                  </summary>
                  <p>{incident.fix}</p>
                </details>
                <button
                  onClick={() => {
                    load(i + 1);
                    go(i < 4 ? 6 : 2);
                  }}
                >
                  Open investigation <ChevronRight />
                </button>
              </section>
            ))}
          </div>
        )}
        <div hidden={view !== 5}>
          <Architecture {...{ spec, report, repo }} />
          <Connection {...{ spec, csv, online, setOnline: N }} />
        </div>
        <footer>
          <span>Prove the promotion before the shopper pays.</span>
          <a href={repo + "/actions"}>Builds & deployments ↗</a>
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
