package io.promoproof.api;

import static org.assertj.core.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import io.promoproof.core.Checkout;
import io.promoproof.ops.*;
import java.net.*;
import java.net.http.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.*;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CheckoutIntegrationTest {
  static final String TOKEN = UUID.randomUUID().toString();
  static final String SOURCE =
      "promotion \"MANGO\" { version: 1; when: count(\"MANGO\") >= 2; apply: fixed_off(INR 50); }";
  static final String HEADER = "id,store,at,member,items,observed,book,policy\n";
  static final Checkout.Input BASKET =
      new Checkout.Input(
          List.of(new Checkout.Item("MANGO", 2)),
          "BOM",
          "IN-MH",
          "Asia/Kolkata",
          "2027-01-01T00:00:00Z",
          false,
          "v1");
  @Container static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:17-alpine");

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", pg::getJdbcUrl);
    registry.add("spring.datasource.username", pg::getUsername);
    registry.add("spring.datasource.password", pg::getPassword);
    registry.add("ADMIN_TOKEN", () -> TOKEN);
  }

  @LocalServerPort int port;
  @Autowired JdbcTemplate db;
  @Autowired Codec codec;
  @Autowired Outbox queue;
  @Autowired Processor processor;
  @Autowired Ledger ledger;
  HttpClient http = HttpClient.newHttpClient();

  JsonNode request(String method, String path, Object body, int status) throws Exception {
    var uri = URI.create("http://localhost:" + port + path);
    String payload = body == null ? "" : body instanceof String text ? text : codec.json(body);
    var builder =
        HttpRequest.newBuilder(uri)
            .method(method, HttpRequest.BodyPublishers.ofString(payload))
            .header("Content-Type", body instanceof String ? "text/csv" : "application/json");
    if (status != 401) builder.header("Authorization", "Bearer " + TOKEN);
    var response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode()).as("%s %s", path, response.body()).isEqualTo(status);
    return codec.tree(response.body());
  }

  JsonNode post(String path, Object body, int code) throws Exception {
    return request("POST", "/api/v1" + path, body, code);
  }

  JsonNode get(String path) throws Exception {
    return request("GET", "/api/v1" + path, null, 200);
  }

  @BeforeEach
  void clear() {
    db.execute("truncate audit_records,policies,policy_versions,outbox cascade");
  }

  void publish(String id) throws Exception {
    String base = "/policies/" + id;
    post("/policies", Map.of("id", id, "source", SOURCE), 201);
    post(base + "/publish", null, 409);
    post(base + "/validate", null, 200);
    var job = post(base + "/verify", Map.of("initial", BASKET, "limit", 100, "seed", 17), 202);
    processor.poll();
    assertThat(get("/jobs/" + job.path("id").asText()).path("state").asText())
        .isEqualTo("SUCCEEDED");
    assertThat(post(base + "/publish", null, 200).get("state").asText()).isEqualTo("PUBLISHED");
  }

  @Test
  void historicalLedgerAndProof() throws Exception {
    publish("v1");
    var receipt = new Ledger.Receipt("R1", "BOM", BASKET.at(), true, "MANGO:2", 30000, "v2", "v1");
    var accepted = post("/receipts", receipt, 202).get(0);
    var duplicate = post("/receipts", receipt, 202).get(0);
    assertThat(duplicate.get("duplicate").asBoolean()).isTrue();
    assertThat(duplicate.get("jobId")).isEqualTo(accepted.get("jobId"));
    post(
        "/receipts/import",
        HEADER
            + "R2,BOM,2027-01-06T00:00:00Z,true,MANGO:2,29000,v2,v1\nR3,BLR,2027-01-01T00:00:00Z,false,UNKNOWN:1,0,v1,v1",
        202);
    while (processor.poll()) {}
    var finding = get("/reconciliation/cases?category=WRONG_PRICE_BOOK").get(0);
    assertThat(finding.get("expected").asInt()).isEqualTo(25000);
    assertThat(
            finding
                .path("evidence")
                .path("calculation")
                .path("trace")
                .get(0)
                .path("discount")
                .asInt())
        .isEqualTo(5000);
    assertThat(get("/reconciliation/cases?category=MATCH").size()).isOne();
    assertThat(get("/reconciliation/cases?category=UNRESOLVED_CATALOG_MAPPING").size()).isOne();
    assertThat(get("/audit").toString()).contains("DUPLICATE_INGESTION");
    post("/policies", Map.of("id", "changed", "source", SOURCE.replace("INR 50", "INR 0")), 201);
    post("/policies/changed/validate", null, 200);
    var diff = get("/policies/v1/compare?to=changed");
    assertThat(diff.path("changed").asInt()).isEqualTo(2);
    assertThat(diff.path("newlyMismatched").asInt()).isOne();
    assertThat(diff.path("resolved").asInt()).isOne();
    publish("v2");
    post("/policies/v1/rollback", null, 200);
    assertThat(get("/policies/v1").path("active").asBoolean()).isTrue();
    post("/policies/v2/retire", null, 200);
    post("/policies/v2/rollback", null, 409);
    assertThatThrownBy(() -> db.update("update policy_versions set source='mutated' where id='v1'"))
        .hasMessageContaining("immutable");
  }

  @Test
  void apiChecksAndReplay() throws Exception {
    request("GET", "/api/v1/jobs", null, 401);
    get("/health");
    request("GET", "/v3/api-docs", null, 200);
    post("/policies", Map.of("id", "bad", "source", "?"), 201);
    post("/policies/bad/validate", null, 422);
    assertThat(get("/audit").toString()).contains("INVALID");
    post("/receipts", Map.of(), 400);
    post("/policies", Map.of("id", "candidate", "source", SOURCE), 201);
    post("/policies/candidate/validate", null, 200);
    var job =
        post(
            "/policies/candidate/verify",
            Map.of("initial", BASKET, "limit", 100, "seed", 12, "ceiling", 100),
            202);
    processor.poll();
    var report = get("/jobs/" + job.get("id").asText()).path("result");
    String id = report.at("/witness/id").asText();
    assertThat(id).hasSize(64);
    post("/policies/candidate/publish", null, 409);
    var replay = post("/counterexamples/" + id + "/replay", null, 202);
    processor.poll();
    assertThat(get("/jobs/" + replay.get("id").asText()).get("result")).isEqualTo(report);
  }

  @Test
  void atomicBatchAndConcurrentDelivery() throws Exception {
    publish("policy");
    post(
        "/receipts/import",
        HEADER
            + "a,BOM,2027-01-01T00:00:00Z,true,MANGO:2,25000,v1,policy\nb,BOM,2027-01-01T00:00:00Z,false,MANGO:2,25000,v1,unknown",
        400);
    assertThat(db.queryForObject("select count(*) from receipts", Long.class)).isZero();
    var receipt =
        new Ledger.Receipt("txn", "BLR", BASKET.at(), true, "MANGO:2", 30000, "v1", "policy");
    try (var pool = Executors.newFixedThreadPool(6)) {
      List<Future<Ledger.Accepted>> responses = new ArrayList<>();
      for (int i = 0; i < 6; i++)
        responses.add(pool.submit(() -> ledger.ingest(receipt, "key").getFirst()));
      int inserted = 0;
      for (var f : responses) if (!f.get().duplicate()) inserted++;
      assertThat(inserted).isOne();
      assertThatThrownBy(
              () ->
                  ledger.ingest(
                      new Ledger.Receipt(
                          "diff", "BOM", BASKET.at(), false, "BAG:1", 100, "v1", "policy"),
                      "key"))
          .isInstanceOf(Conflict.class);
      var futures = new ArrayList<Future<Boolean>>();
      for (int i = 0; i < 6; i++) futures.add(pool.submit(() -> processor.poll()));
      int processed = 0;
      for (var f : futures) if (f.get()) processed++;
      assertThat(processed).isOne();
    }
    assertThat(get("/reconciliation/cases").size()).isOne();
  }

  @Test
  void expiredLeaseAndRetryBudget() throws Exception {
    publish("version");
    var receipt =
        new Ledger.Receipt("expired", "BOM", BASKET.at(), true, "MANGO:2", 25000, "v1", "version");
    UUID id = ledger.ingest(receipt, null).getFirst().jobId();
    queue.dispatch();
    var old = queue.claim().orElseThrow();
    expire(id);
    var fresh = queue.claim().orElseThrow();
    processor.execute(old);
    assertThat(queue.get(id).state()).isEqualTo("RUNNING");
    processor.execute(fresh);
    assertThat(queue.get(id).state()).isEqualTo("SUCCEEDED");
    assertThat(queue.get(id).attempts()).isEqualTo(2);
    var failed =
        ledger
            .ingest(
                new Ledger.Receipt(
                    "bad", "BLR", BASKET.at(), true, "MANGO:2", 25000, "v1", "version"),
                null)
            .getFirst();
    queue.dispatch();
    for (int i = 0; i < 4; i++) {
      queue.fail(queue.claim().orElseThrow(), "transient");
      assertThat(queue.claim()).isEmpty();
      expire(failed.jobId());
    }
    assertThat(queue.get(failed.jobId()).state()).isEqualTo("DEAD");
  }

  void expire(UUID id) {
    db.update("update jobs set available=now()-interval '1 second' where id=?", id);
  }
}
