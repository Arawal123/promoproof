package io.promoproof.worker;

import io.promoproof.ops.Processor;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.*;
import org.springframework.context.annotation.Bean;
import org.springframework.context.event.*;
import org.springframework.scheduling.annotation.*;

@SpringBootApplication(scanBasePackages = "io.promoproof")
@EnableScheduling
public class Worker {
  public static void main(String[] args) {
    SpringApplication.run(Worker.class, args);
  }

  @Bean
  Runner runner(Processor processor) {
    return new Runner(processor);
  }

  static class Runner {
    private final Processor processor;
    private volatile boolean closing;

    Runner(Processor processor) {
      this.processor = processor;
    }

    @EventListener(ContextClosedEvent.class)
    public void stop() {
      closing = true;
    }

    @Scheduled(fixedDelayString = "${POLL_MS:250}")
    public void poll() {
      for (int i = 0; i < 25 && !closing && processor.poll(); i++) {
        /* drain a bounded batch */
      }
    }
  }
}
