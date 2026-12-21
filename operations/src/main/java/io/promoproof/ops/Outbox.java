package io.promoproof.ops;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.slf4j.MDC;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class Outbox {
  private final JdbcTemplate db;
  private final Codec codec;

  public Outbox(JdbcTemplate db, Codec codec) {
    this.db = db;
    this.codec = codec;
  }

  public record Job(
      UUID id,
      String kind,
      String state,
      int attempts,
      int progress,
      String failure,
      JsonNode result,
      UUID correlation) {}

  @Transactional(propagation = Propagation.MANDATORY)
  public Job send(String kind, String policy, String receipt, Object payload) {
    UUID id = UUID.randomUUID();
    String request = MDC.get("correlation");
    UUID correlation = request == null ? UUID.randomUUID() : UUID.fromString(request);
    db.update(
        "insert into outbox(id,correlation,kind,policy,receipt,payload) values (?,?,?,?,?,?)",
        id,
        correlation,
        kind,
        policy,
        receipt,
        codec.json(payload));
    return new Job(id, kind, "QUEUED", 0, 0, null, null, correlation);
  }

  public Job get(UUID id) {
    return list(id, 1, 0).getFirst();
  }

  public List<Job> list(UUID id, int limit, int offset) {
    return db.query(
        """
     select o.id,o.kind,coalesce(j.state,'QUEUED'),j.attempts,j.progress,j.failure,j.result,o.correlation
       from outbox o left join jobs j using(id)
      where (?::uuid is null or o.id=?)
      order by o.created desc,o.id limit ? offset ?
   """,
        (rs, i) ->
            new Job(
                rs.getObject(1, UUID.class),
                rs.getString(2),
                rs.getString(3),
                rs.getInt(4),
                rs.getInt(5),
                rs.getString(6),
                codec.tree(rs.getString(7)),
                rs.getObject(8, UUID.class)),
        id,
        id,
        limit,
        offset);
  }

  @Transactional
  public int dispatch() {
    return db.update(
        """
     with candidates as (
       select id from outbox where delivered is null order by created limit 100 for update skip locked
     ), sent as (
       update outbox set delivered=clock_timestamp() from candidates c where outbox.id=c.id returning outbox.id
     )
     insert into jobs(id,state) select id,'READY' from sent on conflict do nothing
   """);
  }

  public record Lease(
      UUID id,
      int epoch,
      String kind,
      String receipt,
      String policy,
      String payload,
      UUID correlation) {}

  @Transactional
  public Optional<Lease> claim() {
    db.update(
        "update jobs set state='DEAD',failure='Lease expired after retry budget' where state='RUNNING' and attempts>=4 and available<=now()");
    return db
        .query(
            """
     with candidate as (
       select id from jobs where state in ('READY','RUNNING') and available<=now() and attempts<4
        order by available,id limit 1 for update skip locked
     )
     update jobs j set state='RUNNING',attempts=attempts+1,progress=10,available=clock_timestamp()+interval '90 seconds'
       from candidate c join outbox o using(id) where j.id=c.id
     returning j.id,j.attempts,o.kind,o.receipt,o.policy,o.payload,o.correlation
   """,
            (rs, i) ->
                new Lease(
                    rs.getObject(1, UUID.class),
                    rs.getInt(2),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getString(5),
                    rs.getString(6),
                    rs.getObject(7, UUID.class)))
        .stream()
        .findFirst();
  }

  @Transactional
  public void fail(Lease lease, String category) {
    db.update(
        """
     update jobs set state=case when attempts>=4 then 'DEAD' else 'READY' end,
       available=now()+make_interval(secs=>power(2,attempts)),failure=?,progress=0
     where id=? and state='RUNNING' and attempts=?
   """,
        category,
        lease.id,
        lease.epoch);
  }

  public long depth() {
    return db.queryForObject(
        "select count(*) from outbox o left join jobs j using(id) where j.id is null or j.state in ('READY','RUNNING')",
        Long.class);
  }
}
