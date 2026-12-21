package io.promoproof.verify;

import static io.promoproof.core.Checkout.*;
import static org.assertj.core.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

class SearchTest {
  String source =
      "promotion \"Fruit\" { version: 1; when: count(\"FRUIT\") >= 2; apply: fixed_off(INR 51); }";
  Input b =
      new Input(
          List.of(new Item("BAG", 2), new Item("MANGO", 5)),
          "BOM",
          "IN-MH",
          "Asia/Kolkata",
          "2027-01-01T00:00:00Z",
          true,
          "v1");

  @Test
  void reduce() {
    var spec = new Search.Spec(source, source.replace("51", "50"), b, 17, 100, null);
    var report = new Search(spec).run();
    assertThat(new Search(spec).run()).isEqualTo(report);
    assertThat(report.witness().basket().items()).containsExactly(new Item("MANGO", 2));
    assertThat(report.witness().basket().member()).isFalse();
    assertThat(report.witness().invariant()).isEqualTo("UNDERCHARGE");
    assertThat(report.witness().actual().total() + 100)
        .isEqualTo(report.witness().expected().total());
  }

  @Test
  void discover() {
    var empty = new Input(List.of(), "BOM", "IN-MH", b.zone(), b.at(), false, "v1");
    assertThat(new Search(new Search.Spec(source, null, empty, 81, 500, 5000)).run().witness())
        .isNotNull();
    var report = new Search(new Search.Spec(source, null, b, 1, 50, null)).run();
    assertThat(report.witness()).isNull();
    assertThat(report.explored()).isEqualTo(50);
  }
}
