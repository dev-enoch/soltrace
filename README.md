# Soltrace

A portfolio risk terminal for Solana wallets. Soltrace provides deterministic risk evaluation, factor-by-factor portfolio breakdowns, and tracking for Solana holders without requiring wallet connections or signature approvals.

> **Status (Stage 4: Own the Return)**: Soltrace now supports passwordless magic-link authentication, wallet watchlists with Free (3-wallet) and Pro limits, a pure deterministic 6-rule alert engine (hysteresis, cooldown, dedupe, quiet hours), BullMQ alert delivery via Resend email and Telegram bot, background cadence refreshes (60m Free / 10m Pro), Monday weekly digests, and 1-click unsubscribe / account deletion.

---

## Architecture Overview

```text
  [ Client Browser (Zero Secrets, <220 KB) ]
                     │
                     │  Internal API Calls
                     ▼
  [ Next.js API Routes (Node.js Server Runtime) ]
    ├── /api/wallet/[address]  --> Ingestion & Snapshot Pipeline
    ├── /api/score/[address]   --> Pure Deterministic Scoring Engine (v1.0.0)
    ├── /api/badge/[address]   --> Dynamic 440x120 ImageResponse Badge
    ├── /api/narrate           --> Google Gemini (gemini-2.5-flash, factor-driven)
    ├── /api/auth/*            --> Magic Link Auth & 30-day httpOnly Sessions
    ├── /api/watchlist/*       --> Watched Wallets & Score Deltas
    ├── /api/alerts/*          --> 6-Trigger Rule Config & Delivery History
    ├── /api/telegram/webhook  --> Telegram Bot (/start, /score, /watch, /alerts, /mute, /stop)
    ├── /api/unsubscribe       --> 1-Click Notification Opt-Out
    └── /api/cron/tick         --> Serverless Watchlist & Digest Trigger ($0/mo cron)
                     │
         ┌───────────┴───────────┐
         ▼                       ▼
  [ Neon PostgreSQL ]     [ Upstash Redis & BullMQ ]
  - Wallets & Snapshots   - Jupiter Price Cache & Rate Limits
  - Scored History        - Ingest / Price / Delivery Queues
  - Watchlists & Rules    - Watchlist Refresh & Digest Scheduler
```

### Core Tenets
1. **Read-Only Forever**: Soltrace never requests wallet connection signatures, private keys, or seed phrases.
2. **Deterministic Risk**: Generative models narrate scores; they never compute portfolio arithmetic.
3. **Zero Secrets in Client**: All credentials reside strictly on the server and are enforced by automated CI bundle guards.
4. **Own the Data**: No reliance on unmanaged third-party edge functions or borrowed middleware.

---

## Getting Started

### Prerequisites
- Node.js >= 20.0.0
- npm >= 10.0.0

### Installation

```bash
# Clone the repository
git clone https://github.com/dev-enoch/wallet-analyser-sol.git
cd wallet-analyser-sol

# Install dependencies using clean lockfile
npm ci

# Run development server
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) to view the application.

### Running Tests & Verification

```bash
# Run unit test suite (Vitest)
npm run test

# Type checking
npx tsc --noEmit

# Linting
npm run lint

# Production build
npm run build
```

---

## Environment Variables

| Variable | Scope | Required | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server-only | Yes (for /api/narrate) | Google Gemini API key for narrative layer. Never prefix with `NEXT_PUBLIC_`. |
| `SOLANA_RPC_URL` | Server-only | No (defaults to mainnet) | Solana RPC endpoint URL for server-side balance & token queries. |
| `DATABASE_URL` | Server-only | Yes | Neon PostgreSQL pooled connection string for Prisma queries. |
| `REDIS_URL` | Server-only | Yes (for queues) | Upstash/Redis TLS connection string for BullMQ workers and rate limits. |
| `RESEND_API_KEY` | Server-only | Optional (mocks if unset) | Resend API key for magic-link emails, risk alerts, and weekly digests. |
| `TELEGRAM_BOT_TOKEN` | Server-only | Optional (mocks if unset) | Telegram Bot API token for instant alert delivery and slash commands. |
| `APP_URL` | Server-only | No (defaults to soltrace.io) | Canonical server origin used in email links and unsubscribe URLs. |

---

## Roadmap

- [x] **Stage 1: Stabilise (Days 1–7)**: Lockfile repair, security sanitisation, bundle surgery, address validation, CI guardrails.
- [x] **Stage 2: Own the Data (Weeks 2–3)**: Helius DAS ingestion, PostgreSQL snapshot persistence, Upstash Redis caching.
- [x] **Stage 3: Own the Number (Weeks 4–6)**: Deterministic 0–100 risk engine with Concentration, Liquidity, Composition, Quality, and Stability sub-scores, auditable math, and dynamic badges.
- [x] **Stage 4: Own the Return (Weeks 7–9)**: Passwordless auth, watchlists with score deltas, 6-rule alert engine, Telegram/Resend delivery, cadence scheduler, weekly digests, and 1-click unsubscribe.
- [ ] **Stage 5: Own the Market (Weeks 10–12)**: Public launch, Pro tier, developer API.

---

## Deployment & DevOps

See the complete guide in **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** covering:
- **\$0/month Managed Free Stack**: Vercel Hobby + Neon Free + Upstash Free + Resend Free + GitHub Actions/cron-job.org hitting `/api/cron/tick`.
- **\$2–\$4/month Hybrid Managed**: Vercel Hobby + Fly.io `256MB` Worker (`fly.worker.toml`) or Render Blueprint (`render.yaml`).
- **\$1–\$4/month Self-Hosted VPS**: Single-server Docker Compose (`docker-compose.prod.yml`) with Caddy auto-HTTPS, PostgreSQL 16, Redis 7, and automated GHCR CI/CD.

---

## License

This project is licensed under the [MIT License](LICENSE).
