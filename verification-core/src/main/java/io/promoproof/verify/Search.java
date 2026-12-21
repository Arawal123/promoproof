package io.promoproof.verify;

import static io.promoproof.core.Checkout.*;
import static io.promoproof.core.Ppl.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;

public final class Search {
  public record Spec(
      String source, String reference, Input initial, long seed, int limit, Integer ceiling) {}

  public record Witness(
      String id,
      Input basket,
      Program program,
      String invariant,
      Result actual,
      Result expected,
      List<String> reductions) {}

  public record Report(Spec spec, int explored, String scope, Witness witness) {}

  private final Spec spec;
  private final Program program, oracle;
  private final Random random;
  private final List<String> skus = CATALOG.keySet().stream().sorted().toList();
  private final List<String> times = new ArrayList<>();

  public Search(Spec spec) {
    if (spec == null
        || spec.initial == null
        || spec.limit < 1
        || spec.limit > 5000
        || spec.ceiling != null && spec.ceiling < 0)
      throw new IllegalArgumentException("Invalid search budget or input");
    this.spec = spec;
    program = compile(spec.source);
    oracle = spec.reference == null || spec.reference.isBlank() ? null : compile(spec.reference);
    random = new Random(spec.seed);
    evaluate(program, spec.initial);
    times.add(spec.initial.at());
    for (Program p : oracle == null ? List.of(program) : List.of(program, oracle))
      for (Rule r : p.rules())
        for (String b : List.of(r.from(), r.until()))
          for (int offset = -1; offset <= 1; offset++)
            times.add(Instant.parse(b).plusSeconds(offset).toString());
  }

  private Input generate(int i) {
    Input base = spec.initial;
    if (i == 0) return base;
    var items = new ArrayList<Item>();
    if (i % 3 == 0) items.addAll(base.items());
    else if (i % 3 == 1) {
      String id = skus.get(i / 3 % skus.size());
      items.add(new Item(id, 1 + i / 21 % 5));
      items.add(new Item(skus.get((i / 21 + i / 3) % skus.size()), 1));
    } else
      for (int j = 0, k = random.nextInt(1, 6); j < k; j++)
        items.add(new Item(skus.get(random.nextInt(skus.size())), random.nextInt(1, 5)));
    Rule focus = program.rules().get(i % program.rules().size());
    var region = focus.region().equals("*") ? base.region() : focus.region();
    var store = focus.store().equals("*") ? base.store() : focus.store();
    return new Input(
        items,
        i % 7 == 0 ? "ALT" : store,
        i % 7 == 0 ? "IN-KA" : region,
        base.zone(),
        i % 4 == 0 ? base.at() : times.get(i % times.size()),
        i % 2 == 0,
        base.book());
  }

  public static String integrity(Program p, Input b, Result a) {
    if (a.total() < 0 || a.lines().stream().mapToInt(Line::net).sum() != a.total())
      return "CONSERVATION";
    if (!a.equals(evaluate(p, b))) return "DETERMINISM";
    Set<String> groups = new HashSet<>();
    Rule prev = null;
    for (int i = 0; i < p.rules().size(); i++) {
      Rule r = p.rules().get(i);
      Decision d = a.trace().get(i);
      if (!r.name().equals(d.name())
          || prev != null
              && (r.priority() > prev.priority()
                  || r.priority() == prev.priority() && r.name().compareTo(prev.name()) < 0))
        return "PRECEDENCE";
      prev = r;
      if (d.discount() > r.cap()) return "CAP";
      if (d.discount() == 0) continue;
      if (!r.group().isEmpty() && !groups.add(r.group())) return "EXCLUSIVITY";
      Instant t = Instant.parse(b.at());
      if (t.isBefore(Instant.parse(r.from())) || !t.isBefore(Instant.parse(r.until())))
        return "WINDOW";
      if (!r.exclude().isEmpty()) {
        var clean =
            with(
                b,
                b.items().stream().filter(item -> !r.exclude().contains(item.sku())).toList(),
                b.member());
        Program single = new Program(1, List.of(r), List.of());
        if (evaluate(single, clean).discount() != evaluate(single, b).discount())
          return "EXCLUSION";
      }
    }
    return null;
  }

  private String violation(Program p, Input b) {
    Result a = evaluate(p, b);
    String issue = integrity(p, b, a);
    if (issue != null) return issue;
    if (spec.ceiling != null && a.discount() > spec.ceiling) return "DISCOUNT_LIMIT";
    if (oracle != null) {
      int delta = a.total() - evaluate(oracle, b).total();
      if (delta != 0) return delta > 0 ? "OVERCHARGE" : "UNDERCHARGE";
    }
    return null;
  }

  private static Input with(Input b, List<Item> items, boolean member) {
    return new Input(List.copyOf(items), b.store(), b.region(), b.zone(), b.at(), member, b.book());
  }

  private Witness minimize(Input b, String failure) {
    Program p = program;
    List<String> history = new ArrayList<>();
    boolean changed;
    do {
      changed = false;
      for (int i = 0; i < b.items().size(); i++) {
        var items = new ArrayList<>(b.items());
        Item item = items.remove(i);
        for (int q = 0; q < item.qty(); q++) {
          if (q > 0) items.add(i, new Item(item.sku(), q));
          Input smaller = with(b, items, b.member());
          if (failure.equals(violation(p, smaller))) {
            history.add(item.sku() + " " + item.qty() + " → " + q);
            b = smaller;
            changed = true;
            break;
          }
          if (q > 0) items.remove(i);
        }
      }
      if (b.member() && failure.equals(violation(p, with(b, b.items(), false)))) {
        b = with(b, b.items(), false);
        changed = true;
        history.add("Removed membership");
      }
      for (int i = 0; p.rules().size() > 1 && i < p.rules().size(); i++) {
        var rules = new ArrayList<>(p.rules());
        Rule removed = rules.remove(i);
        // Remove a competing rule only when the original scenario still fails with that rule
        // restored.
        if (oracle != null
            && oracle.rules().stream().anyMatch(r -> r.name().equals(removed.name()))) continue;
        Program smaller = new Program(1, List.copyOf(rules), List.of());
        if (failure.equals(violation(smaller, b))) {
          history.add("Removed " + removed.name());
          p = smaller;
          changed = true;
        }
      }
    } while (changed);
    try {
      String id = hash(new ObjectMapper().writeValueAsString(List.of(spec, p, b, failure)));
      return new Witness(
          id, b, p, failure, evaluate(p, b), oracle == null ? null : evaluate(oracle, b), history);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public Report run() {
    String scope =
        "Seeded samples including boundary seconds, pairs, 1–4 units per random line, two membership states and alternate stores. Local reduction only.";
    for (int i = 0; i < spec.limit; i++) {
      Input b = generate(i);
      String failed = violation(program, b);
      if (failed != null) return new Report(spec, i + 1, scope, minimize(b, failed));
    }
    return new Report(spec, spec.limit, scope, null);
  }
}
