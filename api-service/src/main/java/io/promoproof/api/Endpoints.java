package io.promoproof.api;

import io.promoproof.core.*;
import io.promoproof.ops.*;
import io.promoproof.verify.Search;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class Endpoints {
  private final PolicyService policies;
  private final Outbox queue;
  private final Ledger ledger;
  private final JdbcTemplate db;

  public Endpoints(PolicyService policies, Outbox queue, Ledger ledger, JdbcTemplate db) {
    this.policies = policies;
    this.queue = queue;
    this.ledger = ledger;
    this.db = db;
  }

  public record Source(@NotBlank @Size(max = 16384) String source) {}

  public record Evaluation(
      @NotBlank @Size(max = 16384) String source, @NotNull Checkout.Input input) {}

  @GetMapping("/health")
  public Map<String, String> health() {
    db.queryForObject("select 1", Integer.class);
    return Map.of("status", "UP");
  }

  @PostMapping("/policies/compile")
  public Ppl.Program compile(@RequestBody @Valid Source value) {
    return Ppl.compile(value.source);
  }

  @PostMapping("/evaluations")
  public Checkout.Result evaluate(@RequestBody @Valid Evaluation value) {
    return Checkout.evaluate(Ppl.compile(value.source), value.input);
  }

  @PostMapping("/policies")
  @ResponseStatus(HttpStatus.CREATED)
  public PolicyService.Policy create(@RequestBody @Valid PolicyService.Draft draft) {
    return policies.create(draft);
  }

  @GetMapping("/policies")
  public List<PolicyService.Policy> policies(
      @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
      @RequestParam(defaultValue = "0") @Min(0) int offset) {
    return policies.list(null, limit, offset);
  }

  @GetMapping("/policies/{id}")
  public PolicyService.Policy get(@PathVariable String id) {
    return policies.get(id);
  }

  @GetMapping("/policies/{id}/compare")
  public Ledger.Comparison compare(
      @PathVariable String id,
      @RequestParam String to,
      @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
      @RequestParam(defaultValue = "0") @Min(0) int offset) {
    return ledger.compare(id, to, limit, offset);
  }

  @PostMapping("/policies/{id}/validate")
  public PolicyService.Policy validate(@PathVariable String id) {
    return policies.validate(id);
  }

  @PostMapping("/policies/{id}/verify")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Outbox.Job verify(
      @PathVariable String id, @RequestBody PolicyService.Verification request) {
    return policies.verify(id, request);
  }

  @PostMapping("/policies/{id}/{action:publish|rollback|retire}")
  public PolicyService.Policy transition(@PathVariable String id, @PathVariable String action) {
    return policies.transition(id, action);
  }

  @PostMapping("/counterexamples/search")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Outbox.Job search(@RequestBody Search.Spec spec) {
    return policies.search(spec);
  }

  @GetMapping("/counterexamples/{id}")
  public Search.Report witness(@PathVariable String id) {
    return policies.report(id);
  }

  @PostMapping("/counterexamples/{id}/replay")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Outbox.Job replay(@PathVariable String id) {
    return policies.replay(id);
  }

  @PostMapping("/receipts")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public List<Ledger.Accepted> ingest(
      @RequestBody Ledger.Receipt receipt,
      @RequestHeader(value = "Idempotency-Key", required = false) String key) {
    return ledger.ingest(receipt, key);
  }

  @PostMapping(value = "/receipts/import", consumes = "text/csv")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public List<Ledger.Accepted> csv(@RequestBody String csv) {
    return ledger.csv(csv);
  }

  @GetMapping("/jobs/{id}")
  public Outbox.Job job(@PathVariable UUID id) {
    return queue.get(id);
  }

  @GetMapping("/jobs")
  public List<Outbox.Job> jobs(
      @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
      @RequestParam(defaultValue = "0") @Min(0) int offset) {
    return queue.list(null, limit, offset);
  }

  @GetMapping("/reconciliation/cases")
  public List<Ledger.Finding> cases(
      @RequestParam(required = false) String category,
      @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
      @RequestParam(defaultValue = "0") @Min(0) int offset) {
    return ledger.cases(category, limit, offset);
  }

  @GetMapping("/audit")
  public List<Audit> audit(
      @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
      @RequestParam(defaultValue = "0") @Min(0) int offset) {
    return db.query(
        "select subject,action,detail,id,created from audit_records order by id desc limit ? offset ?",
        (rs, i) -> {
          var row = new Audit(rs.getString(1), rs.getString(2), rs.getString(3));
          row.id = rs.getLong(4);
          row.created = rs.getTimestamp(5).toInstant();
          return row;
        },
        limit,
        offset);
  }
}
