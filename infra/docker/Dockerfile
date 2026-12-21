FROM maven:3.9.12-eclipse-temurin-21 AS build
WORKDIR /build
COPY . .
ARG SERVICE
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -pl "$SERVICE-service" -am package -DskipTests && cp "$SERVICE-service/target/$SERVICE-service-1.0.0.jar" /app.jar
FROM eclipse-temurin:21-jre-jammy
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app.jar /app.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --start-period=60s --interval=10s --timeout=4s --retries=8 CMD curl -fsS http://localhost:8080/actuator/health/readiness || exit 1
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65","-jar","/app.jar"]
