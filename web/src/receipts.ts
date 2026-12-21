import { type Program, type Basket, evaluate, catalog } from "./engine";
export const header = "id,store,at,member,items,observed,book,policy";
export const sample = (index: number, id: string) => {
  const a = "BOM,2026-12-31T19:00:00Z,true,MANGO:2,";
  const line = "TX-401," + a + (index === 6 ? "27000,v2," : "25000,v1,") + id;
  return [
    header,
    line,
    index === 5
      ? line
      : "TX-402," + a + (index === 6 ? "30600,v2," : "24900,v1,") + id,
  ].join("\n");
};
export function reconcile(csv: string, policyId: string, p: Program) {
  const [head, ...rows] = csv.trim().split(/\r?\n/);
  if (
    head !== header ||
    !rows.length ||
    rows.length > 500 ||
    csv.length > 256000
  )
    throw Error("Use the sample header and 1–500 rows, up to 256 KB.");
  const seen = new Map<string, string>();
  return rows.map((row, i) => {
    const cells = row.split(","),
      [id, store, at, member, items, observed, book, policy] = cells;
    if (
      cells.length !== 8 ||
      !/^[-\w.]{1,64}$/.test(id) ||
      !["BOM", "BLR"].includes(store) ||
      !["true", "false"].includes(member) ||
      !/^\d{1,9}$/.test(observed) ||
      !["v1", "v2"].includes(book) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(at) ||
      !Number.isFinite(Date.parse(at)) ||
      policy !== policyId
    )
      throw Error(
        "Row " +
          (i + 2) +
          ": invalid fields or unknown policy. Expected " +
          policyId,
      );
    const actual = +observed;
    const b: Basket = {
      items: items.split("|").map((part) => {
        if (!/^[A-Z]+:\d+$/.test(part))
          throw Error("Row " + (i + 2) + ": use SKU:qty");
        const [sku, q] = part.split(":");
        if (!Object.hasOwn(catalog, sku))
          throw Error("Row " + (i + 2) + ": unresolved SKU " + sku);
        return { sku, qty: +q };
      }),
      at,
      member: member === "true",
      store,
      region: store === "BOM" ? "IN-MH" : "IN-KA",
      zone: "Asia/Kolkata",
      book: Date.parse(at) < Date.parse("2027-01-05T00:00:00Z") ? "v1" : "v2",
    };
    const expected = evaluate(p, b),
      reported = evaluate(p, { ...b, book });
    const category = seen.has(id)
      ? seen.get(id) === row
        ? "Duplicate delivery"
        : "Conflicting ID"
      : book !== b.book
        ? "Price book mismatch"
        : actual === expected.total
          ? "Matched"
          : actual === expected.subtotal
            ? "Discount missing"
            : "Total mismatch";
    seen.set(id, row);
    return {
      id,
      actual,
      expected,
      reported,
      b,
      category,
      delta: actual - expected.total,
    };
  });
}
