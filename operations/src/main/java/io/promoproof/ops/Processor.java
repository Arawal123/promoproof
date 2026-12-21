package io.promoproof.ops;

import io.micrometer.core.instrument.MeterRegistry;
import io.promoproof.verify.Search;
import java.util.*;
import org.slf4j.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class Processor {
  private static final Logger log = LoggerFactory.getLogger(Processor.class);
  private final Outbox queue;
  private final Ledger ledger;
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final AuditRepository audit;
  private final Codec codec;
  private final MeterRegistry meters;

  public Processor(
      Outbox queue,
      Ledger ledger,
      JdbcTemplate db,
      TransactionTemplate tx,
      AuditRepository audit,
      Codec codec,
      MeterRegistry meters) {
    this.queue = queue;
    this.ledger = ledger;
    this.db = db;
    this.tx = tx;
    this.audit = audit;
    this.codec = codec;
    this.meters = meters;
    meters.gauge("promoproof.queue.depth", queue, Outbox::depth);
  }

  public boolean poll() {
    queue.dispatch();
    var lease = queue.claim();
    lease.ifPresent(this::execute);
    return lease.isPresent();
  }

  public void execute(Outbox.Lease lease) {
    try (var correlation = MDC.putCloseable("correlation", lease.correlation().toString());
        var job = MDC.putCloseable("job", lease.id().toString())) {
      log.info("Claimed {} attempt {}", lease.kind(), lease.epoch());
      try {
        meters
            .timer("promoproof.processing", "kind", lease.kind())
            .record(
                () -> {
                  // Never hold a database lock while searching.
                  Object result =
                      lease.kind().equals("RECONCILE")
                          ? ledger.reconcile(lease.receipt())
                          : new Search(codec.parse(lease.payload(), Search.Spec.class)).run();
                  tx.executeWithoutResult(status -> finish(lease, result));
                });
      } catch (RuntimeException ex) {
        String category = ex.getClass().getSimpleName();
        log.warn("Execution failed: {}", category);
        queue.fail(lease, category);
        meters.counter("promoproof.failures", "kind", lease.kind()).increment();
      }
    }
  }

  private void finish(Outbox.Lease lease, Object result) {
    // This update fences a resumed worker whose lease was claimed by another replica.
    String json = codec.json(result);
    int won =
        db.update(
            """
     update jobs set state='SUCCEEDED',result=?,failure=null,progress=100
     where id=? and state='RUNNING' and attempts=? and available>clock_timestamp()
   """,
            json,
            lease.id(),
            lease.epoch());
    if (won == 0) {
      log.info("Discarded stale attempt");
      return;
    }
    if (result instanceof Ledger.Finding f) {
      db.update(
          "insert into reconciliation_cases(id,category,expected,evidence) values(?,?,?,?)",
          f.id(),
          f.category(),
          f.expected(),
          codec.json(f.evidence()));
      audit.save(new Audit(f.id(), f.category(), lease.id().toString()));
      log.info("Reconciled: {}", f.category());
    } else if (result instanceof Search.Report r) {
      boolean pass = r.witness() == null;
      db.update(
          "insert into verification_runs(job,policy,explored,passed) values(?,?,?,?)",
          lease.id(),
          lease.policy(),
          r.explored(),
          pass);
      if (!pass)
        db.update(
            "insert into counterexamples(id,job,report) values(?,?,?) on conflict do nothing",
            r.witness().id(),
            lease.id(),
            json);
      if (lease.policy() != null) {
        if (pass)
          db.update(
              "update policy_versions set state='VERIFIED' where id=? and state='VALIDATED'",
              lease.policy());
        audit.save(
            new Audit(lease.policy(), pass ? "VERIFIED" : "VIOLATION", lease.id().toString()));
      }
      log.info("Explored {} samples, witness present: {}", r.explored(), !pass);
    }
  }
}
