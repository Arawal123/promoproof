package io.promoproof.ops;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "audit_records")
public class Audit {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  public Long id;

  @Column(nullable = false, length = 64)
  public String subject;

  @Column(nullable = false, length = 40)
  public String action;

  @Column(nullable = false, columnDefinition = "text")
  public String detail;

  public Instant created;

  protected Audit() {}

  public Audit(String subject, String action, String detail) {
    this.subject = subject;
    this.action = action;
    this.detail = detail;
    this.created = Instant.now();
  }
}
