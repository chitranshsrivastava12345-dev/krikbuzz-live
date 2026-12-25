# Krikbuzz Live

Real-time cricket match centre built with React, Express, PostgreSQL/Prisma, Redis, Socket.IO, native WebSockets and optional Gemini/Groq AI.

## Architecture

```text
Vercel / Vite SPA
        |
        | HTTPS + WSS
        v
Render / Railway API (Node + Express)
        |           |
        |           +-- Redis Socket.IO adapter
        v
PostgreSQL + Prisma
```

The simulator persists every delivery to PostgreSQL, publishes the live event through Socket.IO and native WebSockets, and generates commentary asynchronously. Reconnecting clients replay deliveries newer than their last sequence number.

## Stack

- React 18 + Vite
- Node.js 20 + Express
- Prisma + PostgreSQL
- Redis + Socket.IO adapter
- Native `ws` WebSocket server
- Gemini or Groq
- Docker Compose

## Folder structure

```text
client/src/          React UI and PWA assets
server/src/routes/   REST API routes
server/src/services/ AI, simulator and native WebSocket hub
server/src/middleware Authentication middleware
server/prisma/       Prisma schema and migrations
docs/                Engineering notes
render.yaml          Render backend deployment template
vercel.json          Vercel frontend deployment template
docker-compose.yml   Local PostgreSQL and Redis
```

## Local setup

Requirements: Node.js 20+, npm 10+, Docker.

```bash
docker compose up -d
npm install
cp server/.env.example server/.env
npm run prisma:generate -w server
npm run db:migrate -w server
npm run dev
```

Local URLs:

- Client: http://localhost:5173
- API: http://localhost:4000
- Health: http://localhost:4000/api/health
- Readiness: http://localhost:4000/api/ready

## Environment variables

Backend:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis URL for Socket.IO scaling |
| `JWT_SECRET` | JWT signing secret |
| `CLIENT_ORIGIN`, `FRONTEND_URL` | Comma-separated allowed frontend origins |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Backend listen port |
| `AI_PROVIDER` | `gemini` or `groq` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini credentials/model |
| `GROQ_API_KEY`, `GROQ_MODEL` | Groq credentials/model |
| `SIMULATOR_INTERVAL_MS` | Delivery interval; minimum 1000 ms |

Frontend:

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Public or local backend URL |

Never commit real secrets. Set keys only in deployment environment settings.

## Database

```bash
npm run prisma:generate -w server
npm run db:migrate -w server
```

For the local demo, `db:push` is also supported:

```bash
npm run db:push -w server
```

## API

- `GET /api/health`
- `GET /api/ready`
- `GET /api/matches`
- `POST /api/auth/signup` - `{email,password,name}`
- `POST /api/auth/login` - `{email,password}`
- `GET /api/me`
- `GET /api/matches/:id/balls?since=<seq>`
- `POST /api/matches/:id/predictions` - authenticated `{innings,over,bucket}`
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`
- `POST /api/matches/:id/chat` - authenticated `{text}`
- `POST /api/matches/:id/ask` - `{question}`
- `GET /api/matches/:id/innings/:innings/summary`
- `POST /api/matches/:id/simulate` - ADMIN only

## WebSockets

Socket.IO connects to `VITE_API_URL` with:

```text
matchId=demo&since=<last applied sequence>
```

Events:

- `ball` - persisted ball and optional replay flag
- `commentary` - `{seq,commentary}`
- `chat`
- `leaderboard:update`
- `error`

Native WebSocket:

```text
ws://host:4000/ws?matchId=demo&since=<seq>
wss://host/ws?matchId=demo&since=<seq>
```

Native replay is ordered and sequence-based. It subtracts replay/live races with a database high-water mark and a client event buffer.

## AI

Gemini or Groq may generate commentary and innings summaries. Ask the Match uses deterministic PostgreSQL-derived facts and cannot infer unavailable batter or top-scorer data. Commentary has three retries, an eight-second timeout, and a deterministic fallback. Moderation starts with a deterministic abuse filter and uses the configured provider when available.

## Testing

```bash
npm test -w server
npm run build
```

Tests cover moderation, grounded Ask Match responses, innings highlights, delivery sequence constraints and prediction buckets.

## Deployment

### Render

1. Create a PostgreSQL database and Redis instance.
2. Create a Render Web Service from `render.yaml`.
3. Set `DATABASE_URL`, `REDIS_URL`, and AI keys. `FRONTEND_URL` and `CLIENT_ORIGIN` are preconfigured for `https://krikbuzz-live-bice-nine.vercel.app`.
4. Use `/api/health` for health checks.
5. Render migrations run from `npm run db:migrate -w server`.

### Vercel

1. Import the repository and use `vercel.json`.
2. Set `VITE_API_URL` to the public Render/Railway API URL.
3. Configure CORS on the backend with the exact Vercel HTTPS origin.
4. Configure Socket.IO origin and use `wss://` in production.

## Admin

No demo credentials are committed. Promote a real account securely:

```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'admin@example.com';
```

The user must sign in again to receive a refreshed ADMIN JWT.

## Scaling and known limitations

- Redis supports cross-instance Socket.IO fan-out, but Redis is not a durable replay store; PostgreSQL remains the source of truth.
- 100,000 concurrent users is not claimed without a production load test.
- Database counting for chat rate limiting is per-record and should be replaced by Redis-backed sliding-window limiting for many instances.
- Batter/bowler identities are not stored, so named top-scorer answers remain unavailable.
- Public deployment URLs and credentials require a Render/Vercel account and have not been fabricated.
- PWA/offline support caches the application shell; live match data still requires network connectivity.
