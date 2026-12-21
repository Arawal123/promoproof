package io.promoproof.core;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.regex.*;

public final class Ppl {
  public record Term(String kind, String target, int min) {}

  public record Effect(String kind, String target, int x, int y) {}

  public record Rule(
      String name,
      int version,
      String region,
      String store,
      String from,
      String until,
      boolean member,
      List<Term> terms,
      Effect effect,
      int priority,
      String group,
      List<String> exclude,
      int cap,
      String source,
      String hash) {}

  public record Program(int schema, List<Rule> rules, List<String> warnings) {}

  public record Diagnostic(
      String code, int line, int column, String span, String explanation, String hint) {}

  public static class Error extends IllegalArgumentException {
    public final Diagnostic diagnostic;

    Error(Diagnostic d) {
      super(d.explanation());
      diagnostic = d;
    }
  }

  public static String hash(String s) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private record Token(String text, int offset) {}

  private record Field(Token key, List<Token> values) {}

  private record Ast(Token name, List<Field> fields, String source) {}

  private static final Pattern TOKEN =
      Pattern.compile(
          "\\s+|#[^\\n]*|\"[A-Za-z0-9_.*:+-]+\"|-?\\d+(?:\\.\\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|>=|&&|[{}:,;()]");
  private final String source;
  private final List<Token> tokens = new ArrayList<>();
  private int pos;

  private Ppl(String s) {
    if (s == null || s.length() > 16384)
      throw new IllegalArgumentException("Expected up to 16384 characters");
    source = s;
    Matcher m = TOKEN.matcher(s);
    int i = 0;
    while (i < s.length()) {
      if (!m.region(i, s.length()).lookingAt())
        throw issue(
            new Token(s.substring(i, i + 1), i),
            "LEX",
            "Unexpected character",
            "Use quoted identifiers and plain decimal numbers");
      if (!m.group().isBlank() && !m.group().startsWith("#")) tokens.add(new Token(m.group(), i));
      i = m.end();
    }
    tokens.add(new Token("<end>", s.length()));
  }

  private Error issue(Token t, String code, String msg, String hint) {
    String prefix = source.substring(0, t.offset);
    return new Error(
        new Diagnostic(
            code,
            1 + (int) prefix.chars().filter(c -> c == 10).count(),
            t.offset - prefix.lastIndexOf('\n'),
            t.text,
            msg,
            hint));
  }

  private Token peek() {
    return tokens.get(pos);
  }

  private boolean eat(String text) {
    if (!peek().text.equals(text)) return false;
    pos++;
    return true;
  }

  private Token need(String text) {
    Token t = peek();
    if (!eat(text)) throw issue(t, "SYNTAX", "Expected " + text, "Insert " + text + " here");
    return t;
  }

  private Token take() {
    Token t = peek();
    if (t.text.equals("<end>")) throw issue(t, "EOF", "Unexpected end", "Complete this rule");
    pos++;
    return t;
  }

  private String str(Token t) {
    if (!t.text.startsWith("\""))
      throw issue(t, "STRING", "Expected quoted value", "Use double quotes");
    return t.text.substring(1, t.text.length() - 1);
  }

  private int number(Token t, int min, int max, boolean money) {
    try {
      int n = new BigDecimal(t.text).movePointRight(money ? 2 : 0).intValueExact();
      if (n >= min && n <= max) return n;
    } catch (RuntimeException ignored) {
    }
    throw issue(
        t,
        "RANGE",
        "Invalid " + (money ? "INR amount" : "integer") + " in " + t.text,
        money ? "Use nonnegative INR with up to two decimal places" : "Use " + min + " to " + max);
  }

  private int amount() {
    need("INR");
    return number(take(), 0, 100000000, true);
  }

  private Ast parse() {
    int start = need("promotion").offset;
    Token id = take();
    str(id);
    need("{");
    List<Field> fields = new ArrayList<>();
    while (!eat("}")) {
      Token key = take();
      need(":");
      int a = pos;
      while (!eat(";")) take();
      fields.add(new Field(key, tokens.subList(a, pos - 1)));
    }
    return new Ast(id, fields, source.substring(start, tokens.get(pos - 1).offset + 1));
  }

  private String target(Token t, boolean sku) {
    String id = str(t);
    if (!Checkout.CATALOG.containsKey(id) && (sku || !Checkout.CATEGORIES.contains(id)))
      throw issue(t, "UNKNOWN", "Unknown product or category " + id, "Check catalog spelling");
    return id;
  }

  private String time(Token t) {
    String v = str(t);
    try {
      if (!v.matches("\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(Z|[+-]\\d\\d:\\d\\d)"))
        throw new IllegalArgumentException();
      return OffsetDateTime.parse(v).toInstant().toString();
    } catch (Exception e) {
      throw issue(t, "TIME", "Invalid timestamp", "Use ISO seconds and explicit offset");
    }
  }

  private Rule validate(Ast ast) {
    Map<String, Token> keys = new HashMap<>();
    int version = 0, priority = 0, cap = 100000000;
    String region = "*",
        store = "*",
        from = "2000-01-01T00:00:00Z",
        until = "2100-01-01T00:00:00Z",
        group = "";
    boolean member = false;
    List<String> exclude = new ArrayList<>();
    List<Term> terms = new ArrayList<>();
    Effect effect = null;
    for (Field f : ast.fields) {
      Token k = f.key;
      if (keys.put(k.text, k) != null)
        throw issue(k, "DUPLICATE", "Duplicate field", "Use each attribute once");
      pos = tokens.indexOf(k) + 2;
      switch (k.text) {
        case "version" -> version = number(take(), 1, 1000000, false);
        case "priority" -> priority = number(take(), 0, 1000, false);
        case "cap" -> cap = amount();
        case "region" -> region = str(take());
        case "store" -> store = str(take());
        case "valid_from" -> from = time(take());
        case "valid_until" -> until = time(take());
        case "exclude" -> {
          do {
            exclude.add(target(take(), true));
          } while (eat(","));
        }
        case "stack" -> {
          if (!eat("allow")) {
            need("exclusive");
            need("(");
            group = str(take());
            need(")");
          }
        }
        case "when" -> {
          do {
            if (eat("member")) {
              member = true;
              continue;
            }
            Token op = take();
            if (!Set.of("count", "subtotal").contains(op.text))
              throw issue(op, "CONDITION", "Invalid predicate", "Use count, subtotal or member");
            need("(");
            String id = target(take(), false);
            need(")");
            need(">=");
            terms.add(
                new Term(
                    op.text,
                    id,
                    op.text.equals("count") ? number(take(), 1, 100, false) : amount()));
          } while (eat("&&"));
        }
        case "apply" -> {
          Token op = take();
          need("(");
          if (op.text.equals("fixed_off")) effect = new Effect(op.text, "ALL", amount(), 0);
          else {
            String id = target(take(), false);
            need(",");
            int x = number(take(), 1, 100, false), y = 0;
            if (op.text.equals("buy_get")) {
              need(",");
              y = number(take(), 1, 100, false);
            } else if (!Set.of("percent_off", "cheapest_free").contains(op.text))
              throw issue(
                  op,
                  "EFFECT",
                  "Unknown effect",
                  "Use fixed_off, percent_off, cheapest_free or buy_get");
            effect = new Effect(op.text, id, x, y);
          }
          need(")");
        }
        default -> throw issue(k, "FIELD", "Unknown attribute", "See PPL grammar");
      }
      need(";");
    }
    for (String key : List.of("version", "when", "apply"))
      if (!keys.containsKey(key))
        throw issue(ast.name, "REQUIRED", "Missing " + key, "Add " + key + " field");
    if (!java.time.Instant.parse(from).isBefore(java.time.Instant.parse(until)))
      throw issue(ast.name, "WINDOW", "Empty validity window", "End after start");
    if (terms.stream().anyMatch(t -> exclude.contains(t.target)) || exclude.contains(effect.target))
      throw issue(
          ast.name, "CONFLICT", "Explicit target excluded", "Remove exclusion or change target");
    return new Rule(
        str(ast.name),
        version,
        region,
        store,
        from,
        until,
        member,
        List.copyOf(terms),
        effect,
        priority,
        group,
        List.copyOf(exclude),
        cap,
        ast.source,
        hash(ast.source));
  }

  public static Program compile(String source) {
    Ppl p = new Ppl(source);
    List<Rule> rules = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    do {
      Ast ast = p.parse();
      int next = p.pos;
      Rule r = p.validate(ast);
      p.pos = next;
      if (rules.size() >= 12) throw p.issue(ast.name, "LIMIT", "Too many rules", "Maximum 12");
      for (Rule other : rules) {
        if (r.name.equals(other.name))
          throw p.issue(ast.name, "NAME", "Repeated rule", "Use unique names");
        if ((r.region.equals("*") || other.region.equals("*") || r.region.equals(other.region))
            && r.from.compareTo(other.until) < 0
            && other.from.compareTo(r.until) < 0)
          warnings.add(
              "Potential overlap: "
                  + other.name
                  + " / "
                  + r.name
                  + (r.priority == other.priority ? " (name breaks priority tie)" : ""));
      }
      rules.add(r);
    } while (!p.peek().text.equals("<end>"));
    rules.sort(Comparator.comparingInt(Rule::priority).reversed().thenComparing(Rule::name));
    return new Program(1, List.copyOf(rules), List.copyOf(warnings));
  }
}
