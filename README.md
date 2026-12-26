# Krikbuzz Live

A real-time, mobile-first cricket match centre built with **React + Vite + Tailwind CSS**, **Node.js + Express + `ws`**, **MongoDB (Mongoose)**, and optional **Redis Pub/Sub** for horizontal WebSocket scaling.

---

## Features Implemented

### Mandatory (M1–M7)
- **M1 Auth & Roles**: Signup & login with `bcryptjs` password hashing and JWT Bearer tokens. Roles (`fan` / `admin`) are enforced strictly server-side (`POST /api/auth/signup` always assigns `fan`; `POST /api/matches/:id/simulate` requires `admin`).
- **M2 Live Feed & Accurate Scorecard**: Every delivery is persisted in MongoDB with a monotonically increasing integer `seq` (`unique` compound index `{ matchId, seq }`). Scorecard calculates legal balls only for overs, exact run rate, extras breakdown (wides, no-balls, byes, leg-byes), strike rate, bowler figures (byes/leg-byes excluded from bowler runs; run-outs excluded from bowler wickets), fall of wickets, and chase equation.
- **M3 Sub-Second WebSocket Fan-Out & Replay**: `/ws?matchId=<id>&since=<seq>` pushes every ball immediately after persistence. Reconnecting clients send `?since=<lastSeq>` and receive every missed ball strictly in order, deduplicated against concurrent live balls buffered during replay, before switching to live streaming.
- **M4 Over Predictions & Live Leaderboard**: Predict `0-5`, `6-10`, or `11+` runs before an over starts. Locked the moment the first ball of the over is bowled. DB unique index prevents duplicate predictions per fan per over. Scored automatically when the over completes (`10` exact, `3` adjacent, `0` otherwise).
- **M5 Moderated Fan Chat**: Real-time chat per match with a sliding-window rate limit (**5 messages / 10 seconds**, returning HTTP `429`) and hybrid rule + LLM abuse moderation (returning HTTP `422` for abuse, slurs, threats, or spam).
- **M6 Grounded AI**:
  - **Ball Commentary (non-blocking)**: Runs asynchronously *after* DB save and WS fan-out so it never delays the live feed. Uses ball JSON only; attaches via `{ type: "commentary", seq, commentary }`.
  - **Ask the Match**: Answers questions strictly from computed MongoDB match data. Out-of-scope questions are refused immediately. When an LLM is enabled, a post-generation numeric verifier (`verifyAnswerNumbers`) catches and blocks any number not present in the stored match facts.
- **M7 Product Quality & Accessibility**: Mobile-first bottom-tab layout + desktop 3-column command centre, loading/empty/error states, skip link, ARIA live regions (`aria-live="polite"` score, `aria-live="assertive"` wicket toast), semantic tabs, and keyboard-accessible modals.

### Good to Have (G1–G2)
- **G1 Multi-Instance Redis Pub/Sub**: `docker-compose.yml` runs `api-1` (simulator + WS hub) and `api-2` (WS hub) behind Nginx with Redis pub/sub fan-out and Redis-backed chat rate limiting.
- **G2 AI Innings Summary**: Automatically generates a 1-sentence summary with 3 grounded highlights when each innings finishes.

### Bonus
- **Offline PWA Scorecard**: `manifest.json`, `icon.svg`, and `sw.js` service worker + `localStorage` scorecard caching so the last live scorecard works offline with an offline indicator.
- **Wicket Push Notifications**: Toggle **Alerts** in the header to trigger browser/Service Worker notifications (plus in-app toast) whenever a wicket falls.
- **Voice "Ask the Match"**: Microphone button powered by Web Speech API (`SpeechRecognition`) with optional spoken replies (`speechSynthesis`).

---

## Architecture

```text
React PWA Client (mobile-first)
   ├── REST (Bearer JWT) ──────────► Express API (api-1 / api-2)
   └── WebSocket /ws?matchId&since ─► WS Hub (ws)
                                          │
                                          ├── MongoDB (users, matches, balls, predictions, chat)
                                          ├── Redis Pub/Sub (G1 cross-instance fan-out & rate limit)
                                          └── LLM Provider (Gemini/Groq/OpenRouter/OpenAI + deterministic fallback)
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js >= 20
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or MongoDB Atlas URI

### 1. Configure Environment
Copy `.env.example` to `.env` and adjust `MONGODB_URI`, `JWT_SECRET`, and (optionally) `LLM_PROVIDER` / `LLM_API_KEY`:

```powershell
Copy-Item .env.example .env
```

> **Note:** An LLM API key is optional. Without one, Krikbuzz Live uses its deterministic grounded commentary, moderation guard, Ask-the-Match engine, and 3-highlight innings summary generator so every feature works reliably offline or in CI.

### 2. Install Dependencies
```powershell
npm run install:all
```

### 3. Run Server & Client
Terminal 1 (API + WS hub + always-live `demo` simulator):
```powershell
npm run dev:server
```

Terminal 2 (React Vite client):
```powershell
npm run dev:client
```

Open `http://localhost:5173`.
- Default seeded admin account (for Admin Simulator Controls & `POST /api/matches/demo/simulate`):
  - Email: `admin@krikbuzz.live`
  - Password: `AdminChangeMe123!`

---

## Scaling to 2 Instances with Redis Pub/Sub (G1)

```powershell
docker compose up --build
```

This launches:
- `mongo` on `:27017`
- `redis` on `:6379`
- `api-1` (`SIMULATOR_ENABLED=true`)
- `api-2` (`SIMULATOR_ENABLED=false`)
- `nginx` load balancer on `:4000` (with WebSocket upgrade headers)

---

## Required API Contract

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (`role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists matches including always-live `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` every ball strictly after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Fan/Admin | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/leaderboard` | Public/Optional | Ranked fan prediction leaderboard |
| `POST /api/matches/:id/chat` | Fan/Admin | `{ text }` — 5 msg/10s (`429`), AI moderation (`422`) |
| `POST /api/matches/:id/ask` | Public/Optional | `{ question }` → `{ answer, grounded, source }` |
| `POST /api/matches/:id/simulate` | **Admin only** | Step a ball, override outcome, `start`/`stop`/`reset` simulator |

---

## Running Tests

### Unit Tests (no DB required)
```powershell
npm test
```
Covers scorecard math (legal balls, extras, strike rate, bowler figures, chase RRR), prediction buckets/locking, chat rate limiting & moderation, Ask-the-Match grounding & numeric anti-hallucination verifier, and WS replay/buffer-drain deduplication.

### Live Contract Test (50-client WS fan-out < 1s + reconnect replay)
With the server running on `http://127.0.0.1:4000`:
```powershell
npm run test:contract
```

---

## Walkthrough Q&A Notes

1. **How does a reconnecting fan get missed balls without gaps or duplicates?**
   Every delivery gets a strictly increasing integer `seq` via atomic `findOneAndUpdate({ $inc: { nextSeq: 1 } })` in MongoDB (never resets even when the `demo` match loops to a new cycle). When a client reconnects to `/ws?matchId=demo&since=42`, the hub registers the socket in `replaying` state *before* querying MongoDB. Any live ball broadcast while the DB query is in flight is buffered instead of sent out-of-order. Once MongoDB returns `seq > 42`, the hub emits missed balls in ascending order, drains the live buffer skipping any `seq <= lastSentSeq`, transitions to `live`, and sends `caught_up`.

2. **How do you stop the AI from inventing stats?**
   Three layers of defense: (a) we never ask the LLM to recall stats — we compute a deterministic JSON facts snapshot straight from MongoDB balls and inject only that JSON; (b) out-of-scope questions (weather, salary, history, future predictions) are refused by a pre-classifier and strict system prompt; (c) a post-generation numeric verifier (`verifyAnswerNumbers`) extracts every number from the LLM response and checks it against the JSON facts snapshot — if an unverified number appears, the output is discarded and replaced with a deterministic template answer computed directly from the DB.

3. **What breaks first at 100,000 concurrent fans?**
   - **First bottleneck:** A single Node.js WebSocket process hits memory/FD/event-loop serialization pressure broadcasting 100k JSON frames per ball (plus initial snapshot queries hitting MongoDB on a thundering herd).
   - **Fixes:** (1) Put multiple stateless WS gateway nodes behind a Layer-4/7 LB fed by **Redis Pub/Sub / Kafka** (already prototyped in G1 with `docker-compose.yml`); (2) Pre-serialize each ball JSON string **once per gateway** instead of per socket (already done in `hub.js`); (3) Cache the computed live scorecard and recent balls in **Redis** (and HTTP replay responses behind a short-TTL CDN) so MongoDB is written once per ball instead of read 100,000 times during match start or network blips; (4) Decouple AI commentary and innings summary into an async queue worker so slow LLM calls never contend with real-time delivery.
