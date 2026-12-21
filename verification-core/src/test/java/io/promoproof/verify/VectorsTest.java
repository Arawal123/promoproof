package io.promoproof.verify;

import static io.promoproof.core.Checkout.*;
import static org.assertj.core.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.promoproof.core.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class VectorsTest {
  record Incident(
      String title, String story, String fix, String source, String reference, Input initial) {}

  @Test
  void generate() throws Exception {
    var mapper = new ObjectMapper();
    List<Object> vectors = new ArrayList<>();
    for (int i = 0; i < 7; i++) {
      var incident =
          mapper.readValue(Path.of("../scenarios/" + i + ".json").toFile(), Incident.class);
      var b = incident.initial();
      var fixed = Ppl.compile(incident.reference());
      var p = Ppl.compile(incident.source());
      if (i < 5)
        assertThat(
                new Search(
                        new Search.Spec(incident.source(), incident.reference(), b, 73, 100, null))
                    .run()
                    .witness())
            .isNotNull();
      for (var policy : List.of(p, fixed)) {
        for (int j = 0; j < 10; j++) {
          var input =
              j == 0
                  ? b
                  : new Input(
                      List.of(new Item("MANGO", j), new Item("SAMPLE", 1), new Item("BALM", j)),
                      "BOM",
                      j % 2 == 0 ? "IN-MH" : "IN-KA",
                      b.zone(),
                      "2027-01-0" + j + "T00:00:00Z",
                      j % 3 == 0,
                      j > 4 ? "v2" : "v1");
          vectors.add(Map.of("program", policy, "input", input, "result", evaluate(policy, input)));
        }
      }
    }
    mapper.writeValue(Path.of("target/vectors.json").toFile(), vectors);
  }
}
