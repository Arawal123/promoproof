package io.promoproof.api;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.web.cors.*;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
public class Security {
  static void reject(HttpServletResponse response, int status, String code) throws IOException {
    response.setStatus(status);
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    response
        .getWriter()
        .write("{\"code\":\"" + code + "\",\"correlation\":\"" + MDC.get("correlation") + "\"}");
  }

  @Bean
  SecurityFilterChain secure(
      HttpSecurity http,
      @Value("${ADMIN_TOKEN}") String token,
      @Value(
              "${ALLOWED_ORIGINS:http://localhost:5173,http://127.0.0.1:5173,https://arawal123.github.io}")
          List<String> allowedOrigins)
      throws Exception {
    if (token.isBlank() || token.length() < 24)
      throw new IllegalStateException("ADMIN_TOKEN must have at least 24 characters");
    var cors = new CorsConfiguration();
    cors.setAllowedOrigins(allowedOrigins);
    cors.setAllowedHeaders(List.of("Content-Type", "Authorization", "Idempotency-Key"));
    cors.setExposedHeaders(List.of("X-Correlation-ID"));
    cors.setAllowedMethods(List.of("GET", "POST", "OPTIONS"));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/v1/**", cors);
    byte[] expected = ("Bearer " + token).getBytes(StandardCharsets.UTF_8);
    var auth =
        new OncePerRequestFilter() {
          @Override
          protected void doFilterInternal(
              HttpServletRequest request, HttpServletResponse response, FilterChain chain)
              throws IOException, ServletException {
            String correlation = UUID.randomUUID().toString();
            response.setHeader("X-Correlation-ID", correlation);
            try (var ignored = MDC.putCloseable("correlation", correlation)) {
              long length = request.getContentLengthLong();
              if (length > 1048576) {
                reject(response, 413, "BODY_TOO_LARGE");
                return;
              }
              if (request.getMethod().equals("POST")
                  && length < 0
                  && (request.getContentType() != null
                      || request.getHeader("Transfer-Encoding") != null)) {
                reject(response, 411, "CONTENT_LENGTH_REQUIRED");
                return;
              }
              String header = request.getHeader("Authorization");
              if (header != null
                  && MessageDigest.isEqual(expected, header.getBytes(StandardCharsets.UTF_8))) {
                var identity =
                    UsernamePasswordAuthenticationToken.authenticated(
                        "operator", null, List.of(new SimpleGrantedAuthority("ROLE_OPERATOR")));
                SecurityContextHolder.getContext().setAuthentication(identity);
              }
              chain.doFilter(request, response);
            }
          }
        };
    // The API accepts only explicit Authorization headers. No session or credentials in cookies.
    return http.csrf(csrf -> csrf.disable())
        .cors(c -> c.configurationSource(source))
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(
            a ->
                a.requestMatchers("/api/v1/health", "/actuator/health", "/actuator/health/**")
                    .permitAll()
                    .anyRequest()
                    .hasRole("OPERATOR"))
        .exceptionHandling(
            e -> e.authenticationEntryPoint((r, s, t) -> reject(s, 401, "OPERATOR_TOKEN_REQUIRED")))
        .addFilterBefore(auth, AnonymousAuthenticationFilter.class)
        .build();
  }
}
