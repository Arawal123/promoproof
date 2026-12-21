import {
  catalog,
  compile,
  evaluate,
  hash,
  type Basket,
  type Program,
} from "./engine";
export type Config = {
  source: string;
  reference: string;
  initial: Basket;
  seed: number;
  limit: number;
  ceiling?: number;
  guided?: boolean;
};
export type Observation = {
  kind: "candidate" | "reduce" | "reproduce";
  trial: number;
  basket: Basket;
  actual: number;
  expected: number;
  issue: string | null;
  operation?: string;
  kept?: boolean;
};
// Probe individual products and the basket just below each quantity boundary
// before testing the complete input. All offers and conditions still run.
function probes(initial: Basket, seed: number): Basket[] {
  const items = initial.items;
  const first = items.map((_, i) => ({
    ...initial,
    items: [{ ...items[(i + (seed >>> 0)) % items.length], qty: 1 }],
  }));
  for (const line of items)
    if (line.qty > 1)
      first.push({
        ...initial,
        items: items.map((t) =>
          t === line ? { ...line, qty: line.qty - 1 } : t,
        ),
      });
  const unique = new Map(
    [...first, initial].map((b) => [JSON.stringify(b), b]),
  );
  return Array.from(unique.values());
}
export async function search(
  spec: Config,
  progress = (n: number) => {
    void n;
  },
) {
  const { source, reference, initial, limit, ceiling } = spec;
  const program = compile(source),
    oracle = compile(reference);
  let seed = spec.seed;
  const rand = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  const times = [
    initial.at,
    ...[...program.rules, ...oracle.rules].flatMap((r) =>
      [r.from, r.until].flatMap((t) =>
        [-1, 0, 1].map((s) => new Date(Date.parse(t) + s * 1000).toISOString()),
      ),
    ),
  ];
  const ids = Object.keys(catalog).sort();
  const prefix = spec.guided ? probes(initial, seed) : [initial];
  const events: Observation[] = [];
  let trial = 0;
  function observe(
    kind: Observation["kind"],
    p: Program,
    basket: Basket,
    issue: string | null,
    operation?: string,
    kept?: boolean,
  ) {
    if (kind === "candidate" && trial > 12 && !issue) return;
    events.push({
      kind,
      trial,
      basket,
      actual: evaluate(p, basket).discount,
      expected: evaluate(oracle, basket).discount,
      issue,
      operation,
      kept,
    });
  }
  function check(p: Program, b: Basket) {
    const a = evaluate(p, b);
    if (a.total < 0 || a.lines.reduce((s, l) => s + l.net, 0) !== a.total)
      return "Conservation";
    if (JSON.stringify(a) !== JSON.stringify(evaluate(p, b)))
      return "Determinism";
    const groups = new Set<string>();
    for (const [i, d] of a.trace.entries()) {
      const r = p.rules[i];
      if (d.name !== r.name || (i > 0 && r.priority > p.rules[i - 1].priority))
        return "Precedence";
      if (d.discount > r.cap) return "Rule cap";
      if (!d.discount) continue;
      if (r.group && groups.has(r.group)) return "Exclusivity";
      groups.add(r.group);
      if (
        Date.parse(b.at) < Date.parse(r.from) ||
        Date.parse(b.at) >= Date.parse(r.until)
      )
        return "Validity window";
      if (r.exclude.length) {
        const single = { ...p, rules: [r] };
        if (
          evaluate(single, b).discount !==
          evaluate(single, {
            ...b,
            items: b.items.filter((l) => !r.exclude.includes(l.sku)),
          }).discount
        )
          return "Exclusion";
      }
    }
    if (ceiling !== undefined && a.discount > ceiling) return "Discount limit";
    const diff = a.total - evaluate(oracle, b).total;
    return diff > 0 ? "Overcharge" : diff < 0 ? "Undercharge" : null;
  }
  function reduce(start: Basket, issue: string) {
    let b = start,
      p = program,
      changed = true;
    const history: string[] = [];
    function accept(next: Basket, policy: Program, op: string) {
      const result = check(policy, next);
      observe("reduce", policy, next, result, op, result === issue);
      return result === issue;
    }
    while (changed) {
      changed = false;
      for (let j = 0; j < b.items.length; j++) {
        const item = b.items[j];
        for (let qty = 0; qty < item.qty; qty++) {
          const copy = b.items.slice();
          copy.splice(j, 1, ...(qty ? [{ ...item, qty }] : []));
          const next = { ...b, items: copy };
          if (accept(next, p, item.sku + " × " + item.qty + " → " + qty)) {
            history.push(item.sku + " × " + item.qty + " → " + qty);
            b = next;
            changed = true;
            break;
          }
        }
      }
      if (b.member && accept({ ...b, member: false }, p, "Remove membership")) {
        history.push("Removed membership");
        b = { ...b, member: false };
        changed = true;
      }
      for (const rule of p.rules) {
        if (
          p.rules.length === 1 ||
          oracle.rules.some((r) => r.name === rule.name)
        )
          continue;
        const next = { ...p, rules: p.rules.filter((r) => r !== rule) };
        if (accept(b, next, "Remove rule " + rule.name)) {
          history.push("Removed " + rule.name);
          p = next;
          changed = true;
        }
      }
    }
    const replay = check(p, b);
    observe("reproduce", p, b, replay);
    if (replay !== issue)
      throw Error("Reduced basket no longer reproduces the original failure");
    return {
      id: hash(JSON.stringify([spec, b, p, issue])),
      issue,
      b,
      p,
      history,
      actual: evaluate(p, b),
      expected: evaluate(oracle, b),
    };
  }
  for (let i = 0; i < limit; i++) {
    if (i % 100 === 0) {
      progress(i);
      if (i > 0) await new Promise((r) => setTimeout(r, 0));
    }
    const r = program.rules[i % program.rules.length];
    const basket: Basket =
      i < prefix.length
        ? prefix[i]
        : {
            ...initial,
            items:
              i % 3 === 0
                ? initial.items
                : Array.from({ length: 1 + rand(5) }, () => ({
                    sku: ids[rand(ids.length)],
                    qty: 1 + rand(4),
                  })),
            at: i % 4 ? times[i % times.length] : initial.at,
            member: i % 2 === 0,
            region:
              i % 7 === 0
                ? "IN-KA"
                : r.region === "*"
                  ? initial.region
                  : r.region,
            store:
              i % 7 === 0 ? "BLR" : r.store === "*" ? initial.store : r.store,
          };
    trial = i + 1;
    const issue = check(program, basket);
    observe("candidate", program, basket, issue);
    if (issue)
      return { spec, events, explored: i + 1, witness: reduce(basket, issue) };
  }
  return { spec, events, explored: limit, witness: null };
}
export type Report = Awaited<ReturnType<typeof search>>;
