package io.promoproof.api;

import io.promoproof.core.Ppl;
import io.promoproof.ops.Conflict;
import java.time.DateTimeException;
import java.util.*;
import org.slf4j.MDC;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.*;

@RestControllerAdvice
public class Errors {
  public record Failure(
      String code, String message, String correlation, Ppl.Diagnostic diagnostic) {}

  private ResponseEntity<Failure> reply(int status, String code, String message, Ppl.Diagnostic d) {
    return ResponseEntity.status(status)
        .body(new Failure(code, message, MDC.get("correlation"), d));
  }

  @ExceptionHandler(Ppl.Error.class)
  ResponseEntity<Failure> syntax(Ppl.Error e) {
    return reply(422, "PPL", e.getMessage(), e.diagnostic);
  }

  @ExceptionHandler({NoSuchElementException.class, EmptyResultDataAccessException.class})
  ResponseEntity<Failure> missing() {
    return reply(404, "NOT_FOUND", "Unknown identifier", null);
  }

  @ExceptionHandler(Conflict.class)
  ResponseEntity<Failure> state(Conflict e) {
    return reply(409, "CONFLICT", e.getMessage(), null);
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<Failure> unique() {
    return reply(409, "CONSTRAINT", "Duplicate identifier or invalid reference", null);
  }

  @ExceptionHandler(IllegalArgumentException.class)
  ResponseEntity<Failure> input(IllegalArgumentException e) {
    return reply(400, "INVALID_INPUT", e.getMessage(), null);
  }

  @ExceptionHandler({
    DateTimeException.class,
    HttpMessageNotReadableException.class,
    MethodArgumentNotValidException.class,
    HandlerMethodValidationException.class,
    MethodArgumentTypeMismatchException.class
  })
  ResponseEntity<Failure> malformed() {
    return reply(
        400, "INVALID_REQUEST", "Check field types, ranges, timestamps and required values", null);
  }

  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Failure> database() {
    return reply(503, "DATA_STORE", "Database operation unavailable", null);
  }
}
