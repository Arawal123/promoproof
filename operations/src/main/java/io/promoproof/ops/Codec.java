package io.promoproof.ops;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.*;
import org.springframework.stereotype.Component;

@Component
public class Codec {
  private final ObjectMapper mapper;

  public Codec(ObjectMapper mapper) {
    this.mapper = mapper;
  }

  public String json(Object value) {
    try {
      return mapper.writeValueAsString(value);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException("Serialization failed", ex);
    }
  }

  public <T> T parse(String source, Class<T> type) {
    try {
      return mapper.readValue(source, type);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException("Invalid persisted data", ex);
    }
  }

  public JsonNode tree(String source) {
    return source == null ? null : parse(source, JsonNode.class);
  }
}
