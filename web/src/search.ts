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
};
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
    while (changed) {
      changed = false;
      for (let j = 0; j < b.items.length; j++) {
        const item = b.items[j];
        for (let qty = 0; qty < item.qty; qty++) {
          const copy = b.items.slice();
          copy.splice(j, 1, ...(qty ? [{ ...item, qty }] : []));
          const next = { ...b, items: copy };
          if (check(p, next) === issue) {
            history.push(item.sku + " × " + item.qty + " → " + qty);
            b = next;
            changed = true;
            break;
          }
        }
      }
      if (b.member && check(p, { ...b, member: false }) === issue) {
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
        if (check(next, b) === issue) {
          history.push("Removed " + rule.name);
          p = next;
          changed = true;
        }
      }
    }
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
      await new Promise((r) => setTimeout(r, 0));
    }
    const r = program.rules[i % program.rules.length];
    const basket: Basket =
      i === 0
        ? initial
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
    const issue = check(program, basket);
    if (issue) return { spec, explored: i + 1, witness: reduce(basket, issue) };
  }
  return { spec, explored: limit, witness: null };
}
export type Report = Awaited<ReturnType<typeof search>>;
