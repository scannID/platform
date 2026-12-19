FROM maven:3.9.9-eclipse-temurin-21 AS build

WORKDIR /workspace
COPY pom.xml .
# Maven Central returns HTTP 429 to bursts of CI downloads. Retry with backoff
# instead of failing the whole image build on a transient rate limit.
RUN for attempt in 1 2 3 4 5; do \
      mvn -B -Dmaven.artifact.threads=2 dependency:go-offline && exit 0; \
      echo "dependency:go-offline failed (attempt $attempt), retrying..." >&2; \
      sleep $((attempt * 30)); \
    done; \
    echo "dependency:go-offline failed after 5 attempts" >&2; exit 1
COPY src ./src
RUN for attempt in 1 2 3 4 5; do \
      mvn -B -Dmaven.artifact.threads=2 package -DskipTests && exit 0; \
      echo "mvn package failed (attempt $attempt), retrying..." >&2; \
      sleep $((attempt * 30)); \
    done; \
    echo "mvn package failed after 5 attempts" >&2; exit 1

FROM eclipse-temurin:21-jre-jammy AS runtime

RUN apt-get update \
    && apt-get install --no-install-recommends -y curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system scanny \
    && useradd --system --gid scanny --home-dir /app --shell /usr/sbin/nologin scanny

WORKDIR /app
COPY --from=build --chown=scanny:scanny /workspace/target/*.jar app.jar

USER scanny
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl --fail --silent --show-error http://127.0.0.1:4000/api/health \
    || curl --fail --silent --show-error http://127.0.0.1:4000/health \
    || exit 1

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
