# Engineering notes and walkthrough answers

## Reconnect and replay
Clients send their last applied sequence (`since`) when opening the Socket.IO connection. The server joins the match room and queries all persisted balls with `seq > since`, ordered ascending, then emits them as replay events. The client deduplicates by `seq` and sorts. For strict gap-free replay under concurrent writes, production should use a per-match event cursor/barrier: join room, capture a database high-water mark, replay through that mark, buffer live events above it, then flush the buffer in sequence order. This demo's simple join-then-query approach is a useful baseline but still needs that barrier to eliminate a narrow replay/live race.

## AI grounding
Ask Match loads persisted deliveries and derives score facts in application code. The LLM receives only those facts and is explicitly told to refuse unknown questions. For strict numeric guarantees, route known statistical intents (score, wickets, overs, top scorer) to deterministic SQL/application calculations and use the LLM only to phrase verified results. Current demo data does not identify batter names, so it must not claim a named top scorer.

## What breaks first at 100,000 fans?
A single Node process, its memory, socket file descriptors, database connection pool and outbound fan-out bandwidth are early bottlenecks. Run multiple stateless API/socket instances behind a load balancer with sticky sessions if polling is enabled, Redis adapter for cross-instance fan-out, a shared durable event log, connection limits, backpressure, horizontal autoscaling and a CDN for static assets. Measure p95/p99 event latency and dropped connections with a 50-client test before scaling. Redis Pub/Sub is not a durable replay store; PostgreSQL (or a dedicated log such as Kafka/Redis Streams) remains the source of truth.

## Important production gaps to close
- Make simulator state/sequence allocation transactional per match (e.g. row lock or atomic counter); current `findFirst + 1` can race across multiple simulator instances.
- Use a replay barrier/high-water mark as described above.
- Fix over-completion detection to count legal balls correctly, including wides/no-balls; prediction locking must be based on first delivery of an over and use a DB transaction to avoid races.
- Add Redis-backed distributed chat rate limiting; current limiter is per-process database counting and can race under concurrency.
- Replace the baseline moderation phrase filter with a dedicated moderation provider and human-reporting workflow; fail closed if policy requires it.
- Implement batter/bowler identities and innings/over aggregates before claiming player statistics. Top-scorer Q&A is intentionally unavailable until those data exist.
- Add schema validation, CSRF strategy if using cookies, password reset, email verification, login throttling, audit logs and admin bootstrap security.
- Add contract/integration/load tests, structured logs, metrics, tracing, health/readiness probes and backups.
