# Soltrace Deployment & DevOps Guide (Managed vs. Self-Hosted)

Soltrace is engineered to run identically on **\$0/month serverless managed free tiers**, **low-cost hybrid managed clouds (\$2–\$5/mo)**, or a **single budget self-hosted VPS (\$1–\$4.50/mo)** using `lib/redis.ts` (dual Upstash REST + TCP Redis adapter) and `/api/cron/tick` (optional workerless scheduler trigger).

---

## 1. Cheapest Architecture Matrix

| Deployment Tier | Web Hosting | Database | Redis & Queues | Background Scheduler | Monthly Cost | Best For |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **A. Pure Free Serverless** | **Vercel Hobby** (Free) | **Neon Free** (0.5 GB) | **Upstash Free** (10k cmd/day) | **GitHub Actions** / **cron-job.org** -> `/api/cron/tick` | **\$0 / mo** | MVP, personal use, low-medium traffic |
| **B. Hybrid Managed (Always-On Worker)** | **Vercel Hobby** (Free) | **Neon Free** (0.5 GB) | **Upstash Free** | **Fly.io Worker** (`fly.worker.toml`, 256MB) | **~\$1.94 / mo** | Real-time BullMQ retries + sub-10m Pro cadence |
| **C. Full Self-Hosted Budget VPS** | **Docker + Caddy** | **Postgres 16** (local container) | **Redis 7** (local container) | **Worker container** (`docker-compose.prod.yml`) | **\$1.00 – \$4.50 / mo** | Unlimited snapshots/Redis ops, zero vendor lock-in |
| **D. Oracle Cloud Always Free ARM / VPS** | **Docker + Caddy** | **Postgres 16** | **Redis 7** | **Worker container** | **\$0 / mo** | Maximum resources (up to 4 ARM vCPU / 24GB RAM) |

### Free Provider Tiers Used Across Managed & Self-Hosted
- **Helius RPC & DAS**: Free tier = 1,000,000 credits/month (~50,000 uncached wallet checks/month; 30-min cache keeps repeat visits at 0 credits).
- **Resend Email**: Free tier = 3,000 emails/month (100/day) for magic links, risk alerts, and Monday digests.
- **Google Gemini (`gemini-2.5-flash`)**: Free tier via Google AI Studio for factor-driven executive narration.
- **Telegram Bot API**: Free (`@BotFather`).

---

## 2. Option A: \$0/Month Managed Serverless Setup (Vercel + Neon + Upstash)

This mode requires **zero credit card bills** and **no always-on worker VM**.

### Step 1: Provision Free Managed Services
1. **Neon PostgreSQL**: Create a free project in `us-east-2` / `us-east-1` (`iad1` region) and copy both `DATABASE_URL` (pooled) and `DIRECT_URL` (direct).
2. **Upstash Redis**: Create a free Redis database in the same US-East region and copy `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `REDIS_URL`.
3. **Resend**: Create an API key and verify your sending domain (or use Resend sandbox for testing).
4. **Helius & Gemini**: Obtain `HELIUS_API_KEY` and `GEMINI_API_KEY`.

### Step 2: Sync Database Schema
Run once from your machine against the Neon `DIRECT_URL`:
```bash
npx prisma db push
```

### Step 3: Deploy Web App to Vercel
1. Import the GitHub repository in Vercel (`vercel.json` is pre-configured with `iad1` region and timeouts).
2. Set environment variables in Vercel (**never** prefix secrets with `NEXT_PUBLIC_`):
   - `DATABASE_URL`, `DIRECT_URL`
   - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REDIS_URL`
   - `HELIUS_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`
   - `APP_URL=https://your-app.vercel.app`
   - `CRON_SECRET=<generate a 32-byte random hex string>`

### Step 4: Enable Free Background Watchlist & Digest Scheduling
Because Vercel Hobby allows only 1 daily cron in `vercel.json`, Soltrace includes [`.github/workflows/cron-scheduler.yml`](../.github/workflows/cron-scheduler.yml) plus `POST /api/cron/tick`:
1. In GitHub repo **Settings -> Secrets and variables -> Actions**, add:
   - `SOLTRACE_APP_URL` = `https://your-app.vercel.app`
   - `CRON_SECRET` = `<same secret set in Vercel>`
2. GitHub Actions invokes `POST /api/cron/tick` every 15 minutes at **\$0/mo** (alternatively point a free [cron-job.org](https://cron-job.org) monitor at `POST https://your-app.vercel.app/api/cron/tick` with header `Authorization: Bearer <CRON_SECRET>`).

---

## 3. Option B: Hybrid Managed (Vercel + Fly.io / Render Worker)

For true BullMQ retries, concurrency controls, and 10-minute Pro polling without VPS maintenance:

### Fly.io Worker (~\$1.94/mo for 256MB VM)
```bash
fly launch --config fly.worker.toml --no-deploy
fly secrets set -c fly.worker.toml \
  DATABASE_URL="..." \
  REDIS_URL="rediss://..." \
  UPSTASH_REDIS_REST_URL="..." \
  UPSTASH_REDIS_REST_TOKEN="..." \
  HELIUS_API_KEY="..." \
  RESEND_API_KEY="..." \
  TELEGRAM_BOT_TOKEN="..." \
  APP_URL="https://your-app.vercel.app"
fly deploy -c fly.worker.toml
```

### Render Blueprint (`render.yaml`)
Connect the repo via **Render -> Blueprints**. `render.yaml` deploys both `soltrace-web` (`free` plan) and `soltrace-worker` connected to your external Neon + Upstash free tiers (avoiding Render's paid managed DB/Redis add-ons).

### Full Fly.io App (`fly.toml`)
To host the web frontend on Fly.io instead of Vercel (`auto_stop_machines = "suspend"` keeps idle cost near zero):
```bash
fly launch --config fly.toml --no-deploy
fly secrets set ...
fly deploy --config fly.toml
```

---

## 4. Option C: Self-Hosted Single Budget VPS (\$1 – \$4.50/Month)

Recommended providers:
- **Oracle Cloud Always Free**: \$0/mo (ARM Ampere A1 / AMD micro).
- **RackNerd / ColoCrossing KVM Promo**: ~\$10–\$18/year (~\$1–\$1.50/mo) for 1–2 GB RAM VPS.
- **Hetzner Cloud CX22 / Netcup VPS**: ~€3.79–€4.20/mo (2 vCPU, 4 GB RAM).

`docker-compose.prod.yml` is memory-tuned (`NODE_OPTIONS` + Postgres `shared_buffers=128MB` + Redis `maxmemory=128mb`) to run **Caddy + Next.js Web + BullMQ Worker + PostgreSQL 16 + Redis 7** cleanly inside **1 GB RAM**.

### Step 1: Server Bootstrap (Ubuntu / Debian)
```bash
# 1. Install Docker & Compose plugin
curl -fsSL https://get.docker.com | sh

# 2. Optional but recommended on 1 GB RAM VPS: add 1 GB swap
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 3. Clone repository
git clone https://github.com/dev-enoch/soltrace.git /opt/soltrace
cd /opt/soltrace
cp .env.example .env
```

### Step 2: Configure `.env` & DNS
1. Point an `A` DNS record for `SOLTRACE_DOMAIN` (e.g. `soltrace.yourdomain.com`) to your VPS IP.
2. Open ports `80` and `443` in your firewall (`ufw allow 80,443/tcp`).
3. Edit `/opt/soltrace/.env`:
   - Set `SOLTRACE_DOMAIN=soltrace.yourdomain.com`
   - Set `POSTGRES_PASSWORD=<strong-password>`
   - Set `HELIUS_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`, `CRON_SECRET`
   - Leave `UPSTASH_REDIS_REST_*` empty — `docker-compose.prod.yml` automatically routes `lib/redis.ts` and BullMQ to the local `redis:6379` container!

### Step 3: Launch Stack
```bash
# Sync database schema and start all services with automatic Let's Encrypt HTTPS
docker compose -f docker-compose.prod.yml run --rm migrate
docker compose -f docker-compose.prod.yml up -d
```

### Step 4: Automated Backups & Rolling Updates
- **Daily DB backup** (`scripts/backup-db.sh`, 14-day retention):
  ```bash
  chmod +x scripts/*.sh
  (crontab -l 2>/dev/null; echo "0 3 * * * cd /opt/soltrace && ./scripts/backup-db.sh >> /var/log/soltrace-backup.log 2>&1") | crontab -
  ```
- **1-command update** (`scripts/deploy-vps.sh`):
  ```bash
  ./scripts/deploy-vps.sh
  ```
- **Alternative PaaS UI (Coolify / Dokploy)**: Install Coolify on your VPS (`curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash`), connect this GitHub repo, and point Coolify to `docker-compose.prod.yml` or prebuilt GHCR images (`ghcr.io/<owner>/soltrace-web:latest` and `ghcr.io/<owner>/soltrace-worker:latest`).

---

## 5. Local Full-Stack Docker Development

Spin up Postgres 16 + Redis 7 + auto-migration + Web + Worker locally with one command:
```bash
cp .env.example .env
docker compose up --build
```
The app becomes available at [http://localhost:3000](http://localhost:3000).

---

## 6. Post-Deploy Verification Checklist

1. **Health Endpoint**: `GET https://<domain>/api/health` returns `{ "status": "healthy", "services": { "database": { "status": "up" }, "redis": { "status": "up" } } }`.
2. **Telegram Webhook Registration** (if `TELEGRAM_BOT_TOKEN` is set):
   ```bash
   curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://<your-domain>/api/telegram/webhook"}'
   ```
3. **Manual Cron / Scheduler Test** (Serverless mode):
   ```bash
   curl -X POST "https://<your-domain>/api/cron/tick" \
     -H "Authorization: Bearer ${CRON_SECRET}"
   ```
4. **CI Security Guard**: `.github/workflows/ci.yml` verifies `lint`, `tsc`, `vitest`, `next build`, `npm audit`, and zero leaked `NEXT_PUBLIC_*` credentials in `.next/static`. `.github/workflows/docker-publish.yml` publishes updated `web` and `worker` images to GHCR on every push to `main`.
