import type { Rule, Program, Result } from "./engine";
import { Check, ChevronDown, FileCode2, GitBranch } from "lucide-react";
export const money = (p: number) =>
  (p < 0 ? "-₹" : "₹") +
  (Math.abs(p) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function Code({
  source,
  change,
  error,
  label = "Policy source",
}: {
  source: string;
  change: (v: string) => void;
  error?: string;
  label?: string;
}) {
  return (
    <div className="code">
      <div className="bar">
        <FileCode2 size={15} />{" "}
        {label === "Policy source" ? "promotion.ppl" : "reference.ppl"}
        <span className={error ? "bad" : ""}>
          {error ? (
            "Check syntax"
          ) : (
            <>
              <Check size={14} /> Compiled
            </>
          )}
        </span>
      </div>
      <div className="editor">
        <div className="gutter">
          {source.split("\n").map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <pre aria-hidden="true">
          {source
            .split(/(#[^\n]*|"[^"\n]*"|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_]+\b)/g)
            .map((t, i) => (
              <span
                key={i}
                className={
                  t.startsWith('"')
                    ? "str"
                    : /^[0-9]/.test(t)
                      ? "num"
                      : t.startsWith("#")
                        ? "comment"
                        : /^(promotion|INR|when|apply|version|cap|region|stack|exclude|priority|valid_from|valid_until)$/.test(
                              t,
                            )
                          ? "keyword"
                          : /^\w/.test(t)
                            ? "fn"
                            : ""
                }
              >
                {t}
              </span>
            ))}
          {"\n"}
        </pre>
        <textarea
          aria-label={label}
          maxLength={16384}
          spellCheck={false}
          wrap="off"
          value={source}
          onChange={(e) => change(e.target.value)}
          onScroll={(e) => {
            const t = e.currentTarget;
            t.previousElementSibling!.scrollTo(t.scrollLeft, t.scrollTop);
            t.parentElement!.firstElementChild!.scrollTo(0, t.scrollTop);
          }}
        />
      </div>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
export function Trace({
  result,
  program,
}: {
  result: Result;
  program: Program;
}) {
  return (
    <section className="card trace">
      <div className="heading">
        <GitBranch /> Execution trace{" "}
        <small>
          {result.trace.length} rule{result.trace.length === 1 ? "" : "s"}
        </small>
      </div>
      {result.trace.map((d, i) => (
        <details key={d.name}>
          <summary>
            <ChevronDown />
            {d.name} · v{d.version}{" "}
            <small>
              {d.reason} · {money(d.discount)}
            </small>
          </summary>
          <ol>
            {d.steps.map((s, j) => (
              <li key={j}>{s}</li>
            ))}
          </ol>
          <pre>{program.rules[i].source}</pre>
          <p className="hash">SHA-256 {d.hash}</p>
        </details>
      ))}
      <details>
        <summary>
          <ChevronDown /> Line allocations
        </summary>
        {result.lines.map((line) => (
          <p key={line.sku}>
            {line.sku} · {money(line.gross)} − {money(line.discount)} ={" "}
            {money(line.net)}
          </p>
        ))}
      </details>
    </section>
  );
}
export function Summary({ r }: { r: Result }) {
  return (
    <div className="bill">
      <div>
        Subtotal <strong>{money(r.subtotal)}</strong>
      </div>
      <div className="green">
        Promotion discount <strong>−{money(r.discount)}</strong>
      </div>
      <div className="total">
        Checkout total <strong>{money(r.total)}</strong>
      </div>
    </div>
  );
}
export function describe(r: Rule) {
  return r.name + " v" + r.version + " · " + r.effect.kind;
}
