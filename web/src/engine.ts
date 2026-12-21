import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
export const hash = (s: string) =>
  bytesToHex(sha256(new TextEncoder().encode(s)));
export const catalog: Record<string, [string, string, number]> = {
  MANGO: ["Alphonso mango", "FRUIT", 15000],
  MINI: ["Mango mini", "FRUIT", 4900],
  SOAP: ["Neem soap", "CARE", 6900],
  WASH: ["Face wash", "CARE", 19900],
  BALM: ["Lip balm", "CARE", 9900],
  SAMPLE: ["Trial sachet", "CARE", 0],
  BAG: ["Paper bag", "EXTRA", 100],
};
export type Item = { sku: string; qty: number };
export type Basket = {
  items: Item[];
  store: string;
  region: string;
  zone: string;
  at: string;
  member: boolean;
  book: string;
};
type Term = { kind: string; target: string; min: number };
export type Rule = {
  name: string;
  version: number;
  region: string;
  store: string;
  from: string;
  until: string;
  member: boolean;
  terms: Term[];
  effect: { kind: string; target: string; x: number; y: number };
  priority: number;
  group: string;
  exclude: string[];
  cap: number;
  source: string;
  hash: string;
};
export type Program = { schema: number; rules: Rule[]; warnings: string[] };
export function compile(source: string): Program {
  if (source.length > 16384) throw Error("Source exceeds 16 KiB");
  let end = 0,
    pos = 0;
  const tokens: { text: string; start: number }[] = [];
  function fail(
    msg: string,
    offset = tokens[pos]?.start ?? source.length,
  ): never {
    const before = source.slice(0, offset);
    throw Error(
      "L" +
        before.split("\n").length +
        ":" +
        (offset - before.lastIndexOf("\n")) +
        " · " +
        msg +
        " near " +
        (tokens.find((t) => t.start === offset)?.text ??
          source[offset] ??
          "end"),
    );
  }
  const lex =
    /\s+|#[^\n]*|"[A-Za-z0-9_.*:+-]+"|-?\d+(?:\.\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|>=|&&|[{}:,;()]/y;
  while (end < source.length) {
    const m = lex.exec(source);
    if (!m) fail("Unexpected character. Quote identifiers", end);
    if (m[0].trim() && !m[0].startsWith("#"))
      tokens.push({ text: m[0], start: end });
    end = lex.lastIndex;
  }
  const take = () => tokens[pos++]?.text ?? fail("Incomplete statement");
  const eat = (s: string) => tokens[pos]?.text === s && !!++pos;
  const need = (s: string) => {
    if (!eat(s)) fail("Expected " + s);
  };
  const str = () => {
    if (!tokens[pos]?.text.startsWith('"')) fail("Use double quotes");
    return take().slice(1, -1);
  };
  const number = (min = 1, max = 100, money = false) => {
    if (money) need("INR");
    const s = take(),
      v = Number(s);
    if (
      !Number.isFinite(v) ||
      v < min ||
      v > max ||
      (money ? !/^\d+(\.\d{1,2}0*)?$/.test(s) : !Number.isInteger(v))
    )
      fail(
        "Expected " +
          min +
          " to " +
          max +
          (money ? " INR, up to two decimals" : ""),
        tokens[pos - 1].start,
      );
    return money ? Math.round(v * 100) : v;
  };
  const target = (sku = false) => {
    const id = str();
    if (
      !Object.hasOwn(catalog, id) &&
      (sku || !["FRUIT", "CARE", "EXTRA", "ALL"].includes(id))
    )
      fail("Unknown product or category", tokens[pos - 1].start);
    return id;
  };
  const time = () => {
    const v = str(),
      ms = Date.parse(v);
    if (
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d:\d\d(Z|[+-](?:0\d|1[0-7]):[0-5]\d|[+-]18:00)$/.test(
        v,
      ) ||
      !Number.isFinite(ms) ||
      new Date(v.slice(0, 10)).toISOString().slice(0, 10) !== v.slice(0, 10)
    )
      fail("Use ISO time with explicit offset", tokens[pos - 1].start);
    return new Date(ms).toISOString().replace(".000Z", "Z");
  };
  const rules: Rule[] = [],
    warnings: string[] = [];
  do {
    let start = tokens[pos]?.start;
    need("promotion");
    const name = str();
    need("{");
    let version = 0,
      region = "*",
      store = "*",
      from = "2000-01-01T00:00:00Z",
      until = "2100-01-01T00:00:00Z",
      priority = 0,
      cap = 100000000,
      member = false,
      group = "";
    const exclude: string[] = [],
      terms: Term[] = [],
      seen = new Set<string>();
    let effect: Rule["effect"] | undefined;
    while (!eat("}")) {
      const k = take();
      if (seen.has(k)) fail("Duplicate " + k);
      seen.add(k);
      need(":");
      switch (k) {
        case "version":
          version = number(1, 1000000);
          break;
        case "priority":
          priority = number(0, 1000);
          break;
        case "region":
          region = str();
          break;
        case "store":
          store = str();
          break;
        case "valid_from":
          from = time();
          break;
        case "valid_until":
          until = time();
          break;
        case "cap":
          cap = number(0, 1000000, true);
          break;
        case "exclude":
          do {
            exclude.push(target(true));
          } while (eat(","));
          break;
        case "stack":
          if (!eat("allow")) {
            need("exclusive");
            need("(");
            group = str();
            need(")");
          }
          break;
        case "when":
          do {
            if (eat("member")) {
              member = true;
              continue;
            }
            const kind = take();
            if (!["count", "subtotal"].includes(kind))
              fail("Use count, subtotal or member");
            need("(");
            const id = target();
            need(")");
            need(">=");
            terms.push({
              kind,
              target: id,
              min: kind === "count" ? number() : number(0, 1000000, true),
            });
          } while (eat("&&"));
          break;
        case "apply": {
          const kind = take();
          need("(");
          if (kind === "fixed_off")
            effect = { kind, target: "ALL", x: number(0, 1000000, true), y: 0 };
          else {
            if (!["percent_off", "buy_get", "cheapest_free"].includes(kind))
              fail("Unknown discount");
            const id = target();
            need(",");
            const x = number();
            let y = 0;
            if (kind === "buy_get") {
              need(",");
              y = number();
            }
            effect = { kind, target: id, x, y };
          }
          need(")");
          break;
        }
        default:
          fail("Unknown attribute " + k);
      }
      need(";");
    }
    if (!version || !seen.has("when") || !effect)
      fail("Require version, when and apply", start);
    if (from >= until) fail("End must follow start", start);
    if (
      terms.some((t) => exclude.includes(t.target)) ||
      exclude.includes(effect.target)
    )
      fail("Target excluded", start);
    if (rules.length === 12) fail("Maximum 12 rules", start);
    for (const r of rules) {
      if (r.name === name) fail("Duplicate promotion name", start);
      if (
        (r.region === "*" || region === "*" || r.region === region) &&
        from < r.until &&
        r.from < until
      )
        warnings.push(
          "Potential overlap: " +
            r.name +
            " / " +
            name +
            (r.priority === priority ? " (name breaks priority tie)" : ""),
        );
    }
    const code = source.slice(start, tokens[pos - 1].start + 1);
    rules.push({
      name,
      version,
      region,
      store,
      from,
      until,
      member,
      terms,
      effect,
      priority,
      group,
      exclude,
      cap,
      source: code,
      hash: hash(code),
    });
  } while (pos < tokens.length);
  return {
    schema: 1,
    rules: rules.sort(
      (a, b) => b.priority - a.priority || (a.name < b.name ? -1 : 1),
    ),
    warnings,
  };
}
export const unit = (id: string, book: string) =>
  catalog[id][2] + (book === "v2" && id === "MANGO" ? 2000 : 0);
export function evaluate(p: Program, b: Basket) {
  const qty: Record<string, number> = {},
    balance: Record<string, number> = {};
  let subtotal = 0,
    n = 0;
  const ms = Date.parse(b.at);
  if (!Number.isFinite(ms) || !["v1", "v2"].includes(b.book))
    throw Error("Invalid time or price book");
  const price = (id: string) => unit(id, b.book);
  for (const { sku, qty: q } of b.items) {
    if (
      !Object.hasOwn(catalog, sku) ||
      !Number.isInteger(q) ||
      q < 1 ||
      (n += q) > 100
    )
      throw Error("Unknown product or basket outside 1–100 units");
    qty[sku] = (qty[sku] ?? 0) + q;
    balance[sku] = qty[sku] * price(sku);
    subtotal += price(sku) * q;
  }
  const ids = Object.keys(qty).sort(),
    blocked = new Set<string>();
  const trace = p.rules.map((r) => {
    const region =
      (r.region === "*" || r.region === b.region) &&
      (r.store === "*" || r.store === b.store);
    const valid = ms >= Date.parse(r.from) && ms < Date.parse(r.until);
    let reason = !region
      ? "Store mismatch"
      : !valid
        ? "Outside window"
        : r.member && !b.member
          ? "Member required"
          : "Applied";
    const steps = [
      "Store " + b.store + " / " + b.region + " → " + region,
      "Window at " + b.at + " → " + valid,
      "Member " +
        b.member +
        " · excluded [" +
        ids.filter((id) => r.exclude.includes(id)).join(", ") +
        "]",
    ];
    const select = (target: string) =>
      ids.filter(
        (id) =>
          !r.exclude.includes(id) &&
          (target === "ALL" || id === target || catalog[id][1] === target),
      );
    for (const t of r.terms) {
      const actual = select(t.target).reduce(
        (s, id) => s + qty[id] * (t.kind === "count" ? 1 : price(id)),
        0,
      );
      steps.push(
        t.kind +
          "(" +
          t.target +
          ") " +
          actual +
          " >= " +
          t.min +
          " → " +
          (actual >= t.min),
      );
      if (actual < t.min && reason === "Applied") reason = "Threshold missed";
    }
    if (blocked.has(r.group) && reason === "Applied")
      reason = "Exclusive group taken";
    const e = r.effect,
      targets = select(e.target).sort((a, b) => price(a) - price(b));
    const base = targets.reduce((s, id) => s + balance[id], 0),
      count = targets.reduce((s, id) => s + qty[id], 0);
    let raw = 0;
    if (reason === "Applied") {
      if (e.kind === "fixed_off") raw = e.x;
      else if (e.kind === "percent_off")
        raw = Math.floor((base * e.x + 50) / 100);
      else {
        let free =
          e.y === 0
            ? Number(count >= e.x)
            : Math.floor(count / (e.x + e.y)) * e.y;
        for (const id of targets) {
          const k = Math.min(free, qty[id]);
          raw += Math.min(balance[id], price(id) * k);
          free -= k;
        }
      }
    }
    const discount = Math.min(raw, r.cap, base);
    if (!discount && reason === "Applied") reason = "No payable benefit";
    let left = discount;
    for (const id of targets) {
      let d = Math.min(left, balance[id]);
      balance[id] -= d;
      left -= d;
    }
    if (discount && r.group) blocked.add(r.group);
    steps.push(
      e.kind +
        " · base " +
        base +
        " · raw " +
        raw +
        " · cap " +
        r.cap +
        " · allocated " +
        discount +
        " paise",
    );
    return {
      name: r.name,
      version: r.version,
      hash: r.hash,
      steps,
      reason,
      raw,
      discount,
    };
  });
  const lines = ids.map((sku) => {
    const gross = price(sku) * qty[sku];
    return {
      sku,
      qty: qty[sku],
      unit: price(sku),
      gross,
      discount: gross - balance[sku],
      net: balance[sku],
    };
  });
  const total = lines.reduce((s, l) => s + l.net, 0);
  return { subtotal, discount: subtotal - total, total, lines, trace };
}
export type Result = ReturnType<typeof evaluate>;
