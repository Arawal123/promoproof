package io.promoproof.core;

import static io.promoproof.core.Checkout.*;
import static io.promoproof.core.Ppl.*;
import static org.assertj.core.api.Assertions.*;

import java.util.*;
import net.jqwik.api.*;
import net.jqwik.api.constraints.IntRange;
import org.junit.jupiter.api.Test;

class CheckoutTest {
  static String rule =
      "promotion \"A\" { version: 1; when: count(\"CARE\") >= 1; apply: percent_off(\"CARE\", 15); exclude: \"SAMPLE\"; stack: exclusive(\"A\"); }";

  Input basket(Item... items) {
    return new Input(
        List.of(items), "BOM", "IN-MH", "Asia/Kolkata", "2027-01-01T00:00:00Z", true, "v1");
  }

  @Test
  void invalid() {
    for (String s :
        List.of(
            "",
            rule.replace("15", "101"),
            rule.replace("CARE", "GONE"),
            rule.replace("version", "v"),
            rule.replace("15", "-1"),
            rule + "?",
            rule.replace("version: 1;", ""),
            rule.replace("15);", "15)"),
            rule.replace("exclude", "cap: USD 2; exclude"),
            rule.replace("exclude", "valid_from: \"bad\"; exclude"),
            rule + rule)) assertThatThrownBy(() -> compile(s)).isInstanceOf(Ppl.Error.class);
    try {
      compile("\n  ?");
      fail("invalid");
    } catch (Ppl.Error e) {
      assertThat(e.diagnostic.column()).isEqualTo(3);
      assertThat(e.diagnostic.line()).isEqualTo(2);
    }
  }

  @Test
  void pricing() {
    var p = compile(rule + rule.replace("\"A\" {", "\"B\" {"));
    assertThat(p.rules()).hasSize(2);
    assertThat(p.warnings()).hasSize(1);
    var r = evaluate(p, basket(new Item("SOAP", 1), new Item("SOAP", 1)));
    assertThat(r.total()).isEqualTo(11730);
    assertThat(r.lines()).hasSize(1);
    assertThat(r.trace().getLast().reason()).contains("Exclusive");
    assertThat(evaluate(p, basket()).total()).isZero();
    assertThat(evaluate(p, basket(new Item("SAMPLE", 1))).discount()).isZero();
    assertThat(evaluate(p, basket(new Item("SOAP", 1)), Map.of("SOAP", 10)).discount())
        .isEqualTo(2);
  }

  @Test
  void window() {
    var p =
        compile(
            rule.replace(
                "exclude",
                "valid_from: \"2027-01-01T05:30:00+05:30\"; valid_until: \"2027-01-01T00:00:01Z\"; cap: INR 2; exclude"));
    var b = basket(new Item("SOAP", 1));
    assertThat(evaluate(p, b).discount()).isEqualTo(200);
    assertThat(
            evaluate(
                    p,
                    new Input(
                        b.items(), "BOM", "IN-MH", b.zone(), "2027-01-01T00:00:01Z", true, "v1"))
                .discount())
        .isZero();
  }

  @Property(tries = 100)
  void conservation(
      @ForAll @IntRange(min = 1, max = 100) int q, @ForAll @IntRange(min = 1, max = 100) int pct) {
    var p = compile(rule.replace("15", String.valueOf(pct)));
    var b = basket(new Item("BALM", q));
    var r = evaluate(p, b);
    assertThat(r).isEqualTo(evaluate(p, b));
    assertThat(r.total()).isBetween(0, r.subtotal());
    assertThat(r.total() + r.discount()).isEqualTo(r.subtotal());
  }
}
