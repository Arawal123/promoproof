package io.promoproof.worker;

import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.promoproof.core.Ppl;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.*;

@Testcontainers
class WorkerRecoveryTest {
  @Container
  static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17-alpine");

  @TempDir Path temporary;

  Process start() throws Exception {
    String cp =
        System.getProperty("surefire.test.class.path", System.getProperty("java.class.path"));
    Path args =
        Files.writeString(
            temporary.resolve("args.txt"),
            "-cp \""
                + cp.replace("\\", "\\\\")
                + "\" "
                + Worker.class.getName()
                + " --server.port=0");
    var builder =
        new ProcessBuilder(
            Path.of(System.getProperty("java.home"), "bin", "java").toString(), "@" + args);
    builder.environment().put("SPRING_DATASOURCE_URL", postgres.getJdbcUrl());
    builder.environment().put("SPRING_DATASOURCE_USERNAME", postgres.getUsername());
    builder.environment().put("SPRING_DATASOURCE_PASSWORD", postgres.getPassword());
    builder.environment().put("POLL_MS", "100");
    return builder
        .redirectErrorStream(true)
        .redirectOutput(ProcessBuilder.Redirect.appendTo(temporary.resolve("worker.log").toFile()))
        .start();
  }

  @Test
  void killProcessDuringReconciliationThenRecover() throws Exception {
    var data =
        new DriverManagerDataSource(
            postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    Flyway.configure().dataSource(data).load().migrate();
    JdbcTemplate db = new JdbcTemplate(data);
    String source =
        "promotion \"Fruit\" { version: 1; when: count(\"MANGO\") >= 1; apply: fixed_off(INR 1); }";
    String compiled = new ObjectMapper().writeValueAsString(Ppl.compile(source));
    db.update("insert into policies(family) values('fruit')");
    db.update(
        "insert into policy_versions(id,family,source,digest,compiled,state,published) values('one','fruit',?,?,?,'PUBLISHED',now())",
        source,
        Ppl.hash(source),
        compiled);
    db.update(
        "insert into receipts(id,request_key,digest,store,purchased,member,observed,recorded_book,book,policy) values('r1','r1',?,'BOM','2027-01-01T00:00:00Z',false,14900,'v1','v1','one')",
        Ppl.hash("r1"));
    db.update("insert into receipt_lines values('r1','MANGO',1)");
    db.update(
        "insert into outbox(id,correlation,kind,policy,receipt,payload) values(?,?,'RECONCILE','one','r1','{}')",
        UUID.randomUUID(),
        UUID.randomUUID());
    // Hold a relation lock to stop the actual worker mid-query, after lease commit.
    try (var blocker = data.getConnection();
        var statement = blocker.createStatement()) {
      blocker.setAutoCommit(false);
      statement.execute("lock table receipt_lines in access exclusive mode");
      Process first = start();
      try {
        await()
            .atMost(Duration.ofSeconds(90))
            .until(
                () ->
                    db.queryForObject(
                        """
           select exists (select 1 from pg_stat_activity where wait_event_type='Lock'
             and query like '%from receipt_lines%' and pid<>pg_backend_pid())
         """,
                        Boolean.class));
        assertThat(db.queryForObject("select state from jobs", String.class)).isEqualTo("RUNNING");
      } finally {
        first.destroyForcibly();
        assertThat(first.waitFor(15, TimeUnit.SECONDS)).isTrue();
        blocker.rollback();
      }
    }
    assertThat(db.queryForObject("select count(*) from reconciliation_cases", Integer.class))
        .isZero();
    // Advance just the lease in this disposable database instead of sleeping 90 seconds.
    db.update("update jobs set available=clock_timestamp()-interval '1 second'");
    Process replacement = start();
    try {
      await()
          .atMost(Duration.ofSeconds(90))
          .until(
              () -> "SUCCEEDED".equals(db.queryForObject("select state from jobs", String.class)));
      assertThat(db.queryForObject("select attempts from jobs", Integer.class)).isEqualTo(2);
      assertThat(db.queryForObject("select category from reconciliation_cases", String.class))
          .isEqualTo("MATCH");
      assertThat(db.queryForObject("select expected from reconciliation_cases", Integer.class))
          .isEqualTo(14900);
    } finally {
      replacement.destroy();
      if (!replacement.waitFor(15, TimeUnit.SECONDS)) replacement.destroyForcibly();
    }
  }
}
