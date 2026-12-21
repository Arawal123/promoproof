package io.promoproof.ops;

import com.fasterxml.jackson.databind.JsonNode;
import io.promoproof.core.*;
import io.promoproof.verify.Search;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PolicyService {
  private final JdbcTemplate db;
  private final Codec codec;
  private final AuditRepository audit;
  private final Outbox queue;

  public PolicyService(JdbcTemplate db, Codec codec, AuditRepository audit, Outbox queue) {
    this.db = db;
    this.codec = codec;
    this.audit = audit;
    this.queue = queue;
  }

  public record Draft(
      @NotBlank @Pattern(regexp = "[A-Za-z0-9_@.-]{1,64}") String id,
      @NotBlank @Size(max = 16384) String source,
      @Pattern(regexp = "[A-Za-z0-9_.-]{1,64}") String family) {}

  public record Policy(
      String id,
      String family,
      String source,
      String digest,
      JsonNode compiled,
      String state,
      Instant published,
      boolean active) {}

  public record Verification(
      Checkout.Input initial, int limit, long seed, Integer ceiling, String reference) {}

  @Transactional
  public Policy create(Draft d) {
    String family = d.family == null ? "default" : d.family;
    db.update("insert into policies(family) values(?) on conflict do nothing", family);
    db.update(
        "insert into policy_versions(id,family,source,digest,state) values(?,?,?,?,'DRAFT')",
        d.id,
        family,
        d.source,
        Ppl.hash(d.source));
    audit.save(new Audit(d.id, "DRAFT", Ppl.hash(d.source)));
    return get(d.id);
  }

  public Policy get(String id) {
    return list(id, 1, 0).getFirst();
  }

  public List<Policy> list(String id, int limit, int offset) {
    return db.query(
        """
     select id,family,source,digest,compiled,state,published,active_id=id
     from policy_versions join policies using(family)
     where (?::varchar is null or id=?) order by created desc,id limit ? offset ?
   """,
        (rs, i) ->
            new Policy(
                rs.getString(1),
                rs.getString(2),
                rs.getString(3),
                rs.getString(4),
                codec.tree(rs.getString(5)),
                rs.getString(6),
                rs.getTimestamp(7) == null ? null : rs.getTimestamp(7).toInstant(),
                rs.getBoolean(8)),
        id,
        id,
        limit,
        offset);
  }

  private Policy lock(String id, String state) {
    db.queryForObject("select family from policy_versions where id=? for update", String.class, id);
    Policy p = get(id);
    if (!state.equals(p.state)) throw new Conflict("Expected " + state + " version");
    return p;
  }

  @Transactional(noRollbackFor = Ppl.Error.class)
  public Policy validate(String id) {
    Policy p = lock(id, "DRAFT");
    try {
      var ir = Ppl.compile(p.source);
      db.update(
          "update policy_versions set compiled=?,state='VALIDATED' where id=?", codec.json(ir), id);
      audit.save(new Audit(id, "VALIDATED", codec.json(ir.warnings())));
    } catch (Ppl.Error e) {
      audit.save(new Audit(id, "INVALID", codec.json(e.diagnostic)));
      throw e;
    }
    return get(id);
  }

  @Transactional
  public Outbox.Job verify(String id, Verification request) {
    Policy p = lock(id, "VALIDATED");
    if (request.limit < 100)
      throw new IllegalArgumentException("At least 100 evaluations required for publication");
    if (Boolean.TRUE.equals(
        db.queryForObject(
            """
     select exists(select 1 from outbox o left join jobs j using(id)
      where o.policy=? and kind='VERIFY' and coalesce(j.state,'QUEUED') not in ('DEAD','SUCCEEDED'))
   """,
            Boolean.class,
            id))) throw new Conflict("Verification already pending");
    var spec =
        new Search.Spec(
            p.source,
            request.reference,
            request.initial,
            request.seed,
            request.limit,
            request.ceiling);
    new Search(spec);
    var job = queue.send("VERIFY", id, null, spec);
    audit.save(new Audit(id, "VERIFY_REQUEST", job.id().toString()));
    return job;
  }

  @Transactional
  public Outbox.Job search(Search.Spec spec) {
    new Search(spec);
    return queue.send("SEARCH", null, null, spec);
  }

  @Transactional
  public Policy transition(String id, String action) {
    var p = lock(id, action.equals("publish") ? "VERIFIED" : "PUBLISHED");
    db.queryForObject(
        "select family from policies where family=? for update", String.class, p.family);
    switch (action) {
      case "publish" -> {
        db.update(
            "update policy_versions set state='PUBLISHED',published=clock_timestamp() where id=?",
            id);
        db.update("update policies set active_id=? where family=?", id, p.family);
      }
      case "rollback" -> db.update("update policies set active_id=? where family=?", id, p.family);
      case "retire" -> {
        db.update("update policies set active_id=null where active_id=?", id);
        db.update("update policy_versions set state='RETIRED' where id=?", id);
      }
      default -> throw new IllegalArgumentException("Unknown transition");
    }
    audit.save(new Audit(id, action.toUpperCase(Locale.ROOT), p.digest));
    return get(id);
  }

  public Search.Report report(String id) {
    return codec.parse(
        db.queryForObject("select report from counterexamples where id=?", String.class, id),
        Search.Report.class);
  }

  @Transactional
  public Outbox.Job replay(String id) {
    return search(report(id).spec());
  }
}
