package io.promoproof.core;

import static io.promoproof.core.Ppl.*;

import java.math.*;
import java.time.*;
import java.util.*;

public final class Checkout {
  public record Product(String name, String category, int price) {}

  public static final Map<String, Product> CATALOG =
      Map.of(
          "MANGO", new Product("Alphonso mango", "FRUIT", 15000),
          "MINI", new Product("Mango mini", "FRUIT", 4900),
          "SOAP", new Product("Neem soap", "CARE", 6900),
          "WASH", new Product("Face wash", "CARE", 19900),
          "BALM", new Product("Lip balm", "CARE", 9900),
          "SAMPLE", new Product("Trial sachet", "CARE", 0),
          "BAG", new Product("Paper bag", "EXTRA", 100));
  public static final Set<String> CATEGORIES = Set.of("ALL", "FRUIT", "CARE", "EXTRA");

  public static String historical(String at) {
    return Instant.parse(at).isBefore(Instant.parse("2027-01-05T00:00:00Z")) ? "v1" : "v2";
  }

  public record Item(String sku, int qty) {}

  public record Input(
      List<Item> items,
      String store,
      String region,
      String zone,
      String at,
      boolean member,
      String book) {}

  public record Line(String sku, int qty, int unit, int gross, int discount, int net) {}

  public record Decision(
      String name,
      int version,
      String hash,
      List<String> steps,
      String reason,
      int raw,
      int discount) {}

  public record Result(
      int subtotal, int discount, int total, List<Line> lines, List<Decision> trace) {}

  static boolean matches(String target, String id) {
    return target.equals("ALL") || target.equals(id) || CATALOG.get(id).category.equals(target);
  }

  public static Map<String, Integer> prices(String book) {
    if (!Set.of("v1", "v2").contains(book))
      throw new IllegalArgumentException("Unknown price book");
    Map<String, Integer> prices = new TreeMap<>();
    CATALOG.forEach(
        (k, p) -> prices.put(k, p.price + (book.equals("v2") && k.equals("MANGO") ? 2000 : 0)));
    return prices;
  }

  public static Result evaluate(Program program, Input input) {
    return evaluate(program, input, prices(input.book));
  }

  public static Result evaluate(Program program, Input input, Map<String, Integer> prices) {
    if (input == null
        || input.items == null
        || input.items.size() > 100
        || input.store == null
        || input.region == null
        || input.at == null
        || input.zone == null) throw new IllegalArgumentException("Invalid checkout");
    var local = Instant.parse(input.at).atZone(ZoneId.of(input.zone));
    var time = local.toInstant();
    Map<String, Integer> qty = new TreeMap<>(), balance = new TreeMap<>();
    int subtotal = 0, units = 0;
    for (Item line : input.items) {
      if (line == null
          || line.sku == null
          || !CATALOG.containsKey(line.sku)
          || !prices.containsKey(line.sku)
          || line.qty < 1
          || line.qty > 100
          || (units += line.qty) > 100)
        throw new IllegalArgumentException("Unknown SKU or quantity outside 1..100");
      qty.merge(line.sku, line.qty, Integer::sum);
      int gross = prices.get(line.sku) * line.qty;
      balance.merge(line.sku, gross, Integer::sum);
      subtotal += gross;
    }
    List<Decision> trace = new ArrayList<>();
    Set<String> blocked = new HashSet<>();
    for (Rule r : program.rules()) {
      List<String> steps = new ArrayList<>();
      var eligible = qty.keySet().stream().filter(id -> !r.exclude().contains(id)).toList();
      boolean region =
          (r.region().equals("*") || r.region().equals(input.region))
              && (r.store().equals("*") || r.store().equals(input.store));
      boolean valid =
          !time.isBefore(Instant.parse(r.from())) && time.isBefore(Instant.parse(r.until()));
      steps.add("Store " + input.store + " / " + input.region + " → " + region);
      steps.add("Local time " + local + " → " + valid);
      steps.add(
          "Member "
              + input.member
              + " · excluded "
              + qty.keySet().stream().filter(r.exclude()::contains).toList());
      String reason =
          !region
              ? "Store mismatch"
              : !valid
                  ? "Outside window"
                  : r.member() && !input.member ? "Member required" : "Applied";
      for (Term t : r.terms()) {
        int actual =
            eligible.stream()
                .filter(id -> matches(t.target(), id))
                .mapToInt(id -> qty.get(id) * (t.kind().equals("count") ? 1 : prices.get(id)))
                .sum();
        steps.add(
            t.kind()
                + "("
                + t.target()
                + ") "
                + actual
                + " >= "
                + t.min()
                + " → "
                + (actual >= t.min()));
        if (actual < t.min() && reason.equals("Applied")) reason = "Threshold missed";
      }
      if (blocked.contains(r.group()) && reason.equals("Applied")) reason = "Exclusive group taken";
      Effect e = r.effect();
      var targets =
          eligible.stream()
              .filter(id -> matches(e.target(), id))
              .sorted(Comparator.comparingInt(prices::get))
              .toList();
      int base = targets.stream().mapToInt(balance::get).sum();
      int n = targets.stream().mapToInt(qty::get).sum();
      int raw =
          switch (e.kind()) {
            case "percent_off" ->
                BigDecimal.valueOf(base)
                    .multiply(BigDecimal.valueOf(e.x(), 2))
                    .setScale(0, RoundingMode.HALF_UP)
                    .intValueExact();
            case "fixed_off" -> e.x();
            case "cheapest_free", "buy_get" -> {
              int free = e.y() == 0 ? (n >= e.x() ? 1 : 0) : n / (e.x() + e.y()) * e.y(), value = 0;
              for (String id : targets) {
                int k = Math.min(qty.get(id), free);
                value += Math.min(balance.get(id), prices.get(id) * k);
                free -= k;
              }
              yield value;
            }
            default -> throw new IllegalStateException();
          };
      if (!reason.equals("Applied")) raw = 0;
      int discount = Math.min(base, Math.min(raw, r.cap()));
      if (discount == 0 && reason.equals("Applied")) reason = "No payable benefit";
      steps.add(
          e.kind()
              + " · base "
              + base
              + " · raw "
              + raw
              + " · cap "
              + r.cap()
              + " · allocated "
              + discount
              + " paise");
      int left = discount;
      for (String id : targets) {
        int d = Math.min(left, balance.get(id));
        balance.put(id, balance.get(id) - d);
        left -= d;
      }
      if (discount > 0 && !r.group().isEmpty()) blocked.add(r.group());
      trace.add(new Decision(r.name(), r.version(), r.hash(), steps, reason, raw, discount));
    }
    int total = balance.values().stream().mapToInt(i -> i).sum();
    var lines =
        qty.entrySet().stream()
            .map(
                entry -> {
                  String id = entry.getKey();
                  int q = entry.getValue(), price = prices.get(id), gross = q * price;
                  return new Line(id, q, price, gross, gross - balance.get(id), balance.get(id));
                })
            .toList();
    return new Result(subtotal, subtotal - total, total, lines, trace);
  }
}
