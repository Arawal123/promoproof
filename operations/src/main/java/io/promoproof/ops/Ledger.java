package io.promoproof.ops;

import io.promoproof.core.*;
import io.promoproof.core.Checkout.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.slf4j.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Ledger {
  private static final Logger log = LoggerFactory.getLogger(Ledger.class);
  private final JdbcTemplate db;
  private final Outbox queue;
  private final Codec codec;
  private final AuditRepository audit;

  public Ledger(JdbcTemplate db, Outbox queue, Codec codec, AuditRepository audit) {
    this.db = db;
    this.queue = queue;
    this.codec = codec;
    this.audit = audit;
  }

  public record Receipt(
      String id,
      String store,
      String at,
      Boolean member,
      String items,
      Integer observed,
      String book,
      String policy) {}

  public record Accepted(String id, boolean duplicate, UUID jobId) {}

  public record Finding(
      String id, String category, Integer expected, int observed, Object evidence) {}

  private record Parsed(Receipt receipt, Instant at, Map<String, Integer> qty) {}

  private static String identifier(String id) {
    if (id == null || !id.matches("[A-Za-z0-9_@.-]{1,64}"))
      throw new IllegalArgumentException("Invalid or missing identifier");
    return id;
  }

  private Parsed parse(Receipt receipt) {
    identifier(receipt.id);
    identifier(receipt.store);
    identifier(receipt.book);
    identifier(receipt.policy);
    if (receipt.member == null
        || receipt.items == null
        || receipt.observed == null
        || receipt.observed < 0
        || receipt.at == null)
      throw new IllegalArgumentException("Missing or invalid receipt fields");
    Instant at = Instant.parse(receipt.at);
    if (at.isBefore(Instant.parse("2000-01-01T00:00:00Z"))
        || !at.isBefore(Instant.parse("2100-01-01T00:00:00Z"))
        || at.getNano() % 1000 != 0)
      throw new IllegalArgumentException(
          "Use UTC instants in 2000..2099, microsecond precision or coarser");
    Map<String, Integer> qty = new TreeMap<>();
    int count = 0;
    for (String item : receipt.items.split("\\|", -1)) {
      String[] pair = item.split(":", -1);
      if (pair.length != 2 || !pair[1].matches("[1-9][0-9]{0,2}"))
        throw new IllegalArgumentException("Expected SKU:qty separated by |");
      int n = Integer.parseInt(pair[1]);
      if ((count += n) > 100) throw new IllegalArgumentException("Over 100 units");
      qty.merge(identifier(pair[0]), n, Integer::sum);
    }
    return new Parsed(receipt, at, qty);
  }

  @Transactional
  public List<Accepted> csv(String csv) {
    var rows = csv.lines().limit(502).toList();
    if (rows.size() < 2
        || rows.size() > 501
        || !rows.getFirst().equals("id,store,at,member,items,observed,book,policy"))
      throw new IllegalArgumentException("Expected receipt CSV header and 1..500 records");
    var parsed = new ArrayList<Parsed>();
    List<Integer> badRows = new ArrayList<>();
    for (int i = 1; i < rows.size(); i++) {
      try {
        String[] f = rows.get(i).split(",", -1);
        if (f.length != 8 || !Set.of("true", "false").contains(f[3]))
          throw new IllegalArgumentException();
        parsed.add(
            parse(
                new Receipt(
                    f[0],
                    f[1],
                    f[2],
                    Boolean.valueOf(f[3]),
                    f[4],
                    Integer.valueOf(f[5]),
                    f[6],
                    f[7])));
      } catch (IllegalArgumentException | DateTimeException ex) {
        badRows.add(i + 1);
      }
    }
    if (!badRows.isEmpty())
      throw new IllegalArgumentException("Invalid receipt CSV lines " + badRows);
    var result = new ArrayList<Accepted>();
    for (int i = 0; i < parsed.size(); i++) {
      Parsed p = parsed.get(i);
      try {
        result.add(persist(p, p.receipt.id));
      } catch (IllegalArgumentException e) {
        throw new IllegalArgumentException("Line " + (i + 2) + ": " + e.getMessage());
      }
    }
    return result;
  }

  @Transactional
  public List<Accepted> ingest(Receipt receipt, String key) {
    if (key != null && !key.matches("[A-Za-z0-9_.:-]{1,128}"))
      throw new IllegalArgumentException("Invalid Idempotency-Key");
    return List.of(persist(parse(receipt), key == null ? receipt.id : key));
  }

  private Accepted persist(Parsed parsed, String key) {
    Receipt r = parsed.receipt;
    String digest = Ppl.hash(codec.json(r));
    int inserted =
        db.update(
            """
     insert into receipts(id,request_key,digest,store,purchased,member,observed,recorded_book,book,policy)
     select ?,?,?,b.store,?,?,?,?,b.book,p.id from price_books b cross join policy_versions p
     where b.store=? and b.effective<=? and p.id=? and p.published is not null
     order by b.effective desc limit 1 on conflict do nothing
   """,
            r.id,
            key,
            digest,
            Timestamp.from(parsed.at),
            r.member,
            r.observed,
            r.book,
            r.store,
            Timestamp.from(parsed.at),
            r.policy);
    if (inserted == 0) {
      var old =
          db.query(
              """
       select r.id,r.digest,o.id from receipts r join outbox o on r.id=o.receipt
       where r.id=? or request_key=?
     """,
              (rs, i) -> {
                if (!digest.equals(rs.getString(2)))
                  throw new Conflict("Receipt ID or idempotency key reused for different data");
                return new Accepted(rs.getString(1), true, rs.getObject(3, UUID.class));
              },
              r.id,
              key);
      if (old.isEmpty())
        throw new IllegalArgumentException(
            "Unknown store, unavailable price book or unpublished policy");
      audit.save(new Audit(r.id, "DUPLICATE_INGESTION", old.getFirst().jobId.toString()));
      return old.getFirst();
    }
    db.batchUpdate(
        "insert into receipt_lines(receipt,sku,qty) values(?,?,?)",
        parsed.qty.entrySet().stream()
            .map(e -> new Object[] {r.id, e.getKey(), e.getValue()})
            .toList());
    var job = queue.send("RECONCILE", r.policy, r.id, Map.of("digest", digest));
    audit.save(new Audit(r.id, "RECEIVED", job.id().toString()));
    log.info("Queued reconciliation in receipt transaction for job {}", job.id());
    return new Accepted(r.id, false, job.id());
  }

  private record Snapshot(
      String store,
      String region,
      String zone,
      String at,
      boolean member,
      int observed,
      String recordedBook,
      String book,
      String policy,
      String digest,
      String compiled) {}

  @Transactional(readOnly = true)
  public Finding reconcile(String receipt) {
    var data =
        db.queryForObject(
            """
     select r.store,s.region,s.zone,r.purchased,r.member,r.observed,r.recorded_book,r.book,r.policy,p.digest,p.compiled
     from receipts r join stores s on s.id=r.store join policy_versions p on p.id=r.policy
     where r.id=?
   """,
            (rs, i) ->
                new Snapshot(
                    rs.getString(1),
                    rs.getString(2),
                    rs.getString(3),
                    rs.getTimestamp(4).toInstant().toString(),
                    rs.getBoolean(5),
                    rs.getInt(6),
                    rs.getString(7),
                    rs.getString(8),
                    rs.getString(9),
                    rs.getString(10),
                    rs.getString(11)),
            receipt);
    var items = new ArrayList<Item>();
    Map<String, Integer> prices = new TreeMap<>();
    var missing = new ArrayList<String>();
    db.query(
        """
     select l.sku,l.qty,p.paise from receipt_lines l
     left join product_prices p on p.store=? and p.book=? and p.sku=l.sku where receipt=? order by sku
   """,
        rs -> {
          String id = rs.getString(1);
          items.add(new Item(id, rs.getInt(2)));
          int price = rs.getInt(3);
          if (rs.wasNull() || !Checkout.CATALOG.containsKey(id)) missing.add(id);
          else prices.put(id, price);
        },
        data.store,
        data.book,
        receipt);
    var input =
        new Input(items, data.store, data.region, data.zone, data.at, data.member, data.book);
    if (!missing.isEmpty())
      return new Finding(
          receipt,
          "UNRESOLVED_CATALOG_MAPPING",
          null,
          data.observed,
          Map.of("missing", missing, "input", input));
    var expected = Checkout.evaluate(codec.parse(data.compiled, Ppl.Program.class), input, prices);
    String category =
        !data.book.equals(data.recordedBook)
            ? "WRONG_PRICE_BOOK"
            : expected.total() == data.observed
                ? "MATCH"
                : data.observed == expected.subtotal()
                    ? "MISSING_DISCOUNT_PATTERN"
                    : "TOTAL_MISMATCH";
    return new Finding(
        receipt,
        category,
        expected.total(),
        data.observed,
        Map.of(
            "input",
            input,
            "recordedBook",
            data.recordedBook,
            "policy",
            data.policy,
            "hash",
            data.digest,
            "calculation",
            expected,
            "delta",
            data.observed - expected.total()));
  }

  public List<Finding> cases(String category, int limit, int offset) {
    return db.query(
        """
     select c.id,c.category,c.expected,r.observed,c.evidence from reconciliation_cases c join receipts r using(id)
     where (?::varchar is null or category=?) order by c.created desc,c.id limit ? offset ?
   """,
        (rs, i) ->
            new Finding(
                rs.getString(1),
                rs.getString(2),
                rs.getObject(3, Integer.class),
                rs.getInt(4),
                codec.tree(rs.getString(5))),
        category,
        category,
        limit,
        offset);
  }

  public record Difference(
      String id,
      int observed,
      int before,
      int after,
      int oldDiscount,
      int newDiscount,
      String status) {}

  public record Comparison(
      int checked, long changed, long newlyMismatched, long resolved, List<Difference> rows) {}

  @Transactional(readOnly = true)
  public Comparison compare(String from, String to, int limit, int offset) {
    var versions =
        db.query(
            """
     select id,compiled from policy_versions where id in (?,?) and compiled is not null
   """,
            (rs, i) -> Map.entry(rs.getString(1), codec.parse(rs.getString(2), Ppl.Program.class)),
            identifier(from),
            identifier(to));
    if (versions.size() != 2)
      throw new IllegalArgumentException("Choose two distinct validated versions");
    var programs = Map.ofEntries(versions.getFirst(), versions.getLast());
    List<Difference> rows =
        db.query(
            """
     select id, observed, evidence from reconciliation_cases join receipts using(id)
     where expected is not null order by reconciliation_cases.created,id limit ? offset ?
   """,
            (rs, i) -> {
              var evidence = codec.tree(rs.getString("evidence"));
              var input = codec.parse(evidence.get("input").toString(), Input.class);
              Map<String, Integer> prices = new TreeMap<>();
              evidence
                  .at("/calculation/lines")
                  .forEach(line -> prices.put(line.get("sku").asText(), line.get("unit").asInt()));
              var before = Checkout.evaluate(programs.get(from), input, prices);
              var after = Checkout.evaluate(programs.get(to), input, prices);
              int observed = rs.getInt("observed");
              String status =
                  before.total() == after.total()
                      ? "UNCHANGED"
                      : before.total() == observed
                          ? "NEW_MISMATCH"
                          : after.total() == observed ? "RESOLVED" : "CHANGED_MISMATCH";
              return new Difference(
                  rs.getString("id"),
                  observed,
                  before.total(),
                  after.total(),
                  before.discount(),
                  after.discount(),
                  status);
            },
            limit,
            offset);
    return new Comparison(
        rows.size(),
        rows.stream().filter(r -> r.before != r.after).count(),
        rows.stream().filter(r -> r.status.equals("NEW_MISMATCH")).count(),
        rows.stream().filter(r -> r.status.equals("RESOLVED")).count(),
        rows);
  }
}
