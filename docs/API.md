# Soltrace API Specification (v0.5.0 - Stage 4)

All API endpoints are hosted server-side and enforce zero client-side credential exposure.

---

## 1. Wallet Ingestion & Snapshot

### `GET /api/wallet/:address`

Fetches native SOL and SPL token balances via Helius DAS, normalizes decimals, calculates USD valuations via Jupiter with Redis caching, and returns the wallet's portfolio snapshot.

#### Path Parameters
- `address` (string, required): A valid 32–44 character Base58 Solana public key.

#### Query Parameters
- `fresh` (boolean, optional): If `true`, bypasses the 30-minute idempotency cache and triggers a fresh on-chain re-ingestion (subject to rate limit budget).

#### Response (200 OK)
```json
{
  "address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "cached": true,
  "snapshot": {
    "id": "snap_cmw...",
    "takenAt": "2026-11-14T12:00:00.000Z",
    "slot": "348920112",
    "totalUsd": 4210.55,
    "pricedPct": 96.4,
    "truncated": false,
    "holdings": [
      {
        "mint": "So11111111111111111111111111111111111111112",
        "symbol": "SOL",
        "name": "Solana",
        "logoUrl": "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
        "amount": 12.4,
        "priceUsd": 210.0,
        "valueUsd": 2604.0,
        "decimals": 9,
        "pct": 61.8,
        "isDust": false
      }
    ],
    "other": {
      "count": 3841,
      "valueUsd": 18.22
    }
  },
  "score": null,
  "scoreStatus": "pending"
}
```

#### Error Responses
- **400 Bad Request**: Invalid address.
  ```json
  { "error": "Invalid Solana wallet address. Address must be a valid 32-44 character Base58 public key." }
  ```
- **429 Too Many Requests**: Rate limit or daily RPC credit ceiling reached. Includes `Retry-After` header.
  ```json
  { "error": "Daily ingestion ceiling reached for this wallet (20 checks/day).", "code": "RATE_LIMIT_EXCEEDED" }
  ```
- **502 Bad Gateway**: External provider outage.
  ```json
  { "error": "Solana RPC provider is currently unreachable. Please check network status and retry.", "code": "PROVIDER_OUTAGE" }
  ```

---

## 2. Deterministic Risk Score (v1.0.0)

### `GET /api/score/:address`

Retrieves the deterministic 0–100 risk score, 5 dimensional sub-scores, top 3 algorithmic drivers, and up to 30 historical score snapshots.

#### Response (200 OK - Scored)
```json
{
  "address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "score": {
    "scoreVersion": "1.0.0",
    "total": 78,
    "band": "B",
    "subscores": {
      "concentration": 70,
      "liquidity": 85,
      "composition": 75,
      "quality": 82,
      "stability": 80
    },
    "drivers": [
      {
        "factor": "c1",
        "category": "concentration",
        "impact": "positive",
        "magnitude": 6.5,
        "message": "Top holding represents 28.4% of portfolio value. Moderate concentration risk."
      }
    ],
    "computedAt": "2026-11-26T14:00:00.000Z"
  },
  "scoreStatus": "scored",
  "history": [
    {
      "snapshotId": "snap_1",
      "takenAt": "2026-11-20T12:00:00.000Z",
      "score": 76,
      "band": "B"
    }
  ]
}
```

#### Response (200 OK - Insufficient Data Guard)
Returned when `< 60%` of portfolio value can be priced via verified DEX liquidity pools:
```json
{
  "address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "score": null,
  "scoreStatus": "insufficient_data",
  "message": "Wallet has insufficient priced data to compute deterministic score.",
  "history": []
}
```

---

## 3. Dynamic Score Badge

### `GET /api/badge/:address.png`

Generates a dynamic 440×120 PNG image badge suitable for embedding in GitHub READMEs, websites, or social media.

#### URL Variations
- `/api/badge/:address.png`
- `/api/badge/:address`

#### Response
- Content-Type: `image/png`
- Renders wallet address (shortened), 0–100 score, and colored risk band badge (A=Emerald, B=Green, C=Amber, D=Orange, F=Red).

---

## 4. Executive Risk Narration

### `POST /api/narrate`

Generates 2–3 sentences of empirical, risk-focused commentary in Soltrace's voice using Google Gemini (`gemini-2.5-flash`), driven strictly by the pre-computed factor table. If Gemini is unreachable or unconfigured, gracefully falls back to a deterministic narration template.

#### Request Body
```json
{
  "address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "total": 78,
  "band": "B",
  "subscores": {
    "concentration": 70,
    "liquidity": 85,
    "composition": 75,
    "quality": 82,
    "stability": 80
  },
  "drivers": [
    {
      "factor": "c1",
      "category": "concentration",
      "impact": "positive",
      "message": "Top holding represents 28.4% of portfolio value."
    }
  ]
}
```

#### Response (200 OK)
```json
{
  "narration": "Wallet scores 78/100 in Risk Band B. Top holding represents 28.4% of portfolio value with strong liquidity across Raydium and Orca pools. Primary vulnerability is concentration (70/100), while liquidity remains strongest (85/100).",
  "model": "gemini-2.5-flash",
  "generatedAt": "2026-11-26T14:00:00.000Z",
  "fallback": false
}
```

---

## 5. System Observability & Health

### `GET /api/health`

Reports database, cache, and RPC operational health.

#### Response (200 OK)
```json
{
  "status": "healthy",
  "version": "0.3.0",
  "timestamp": "2026-11-14T12:00:00.000Z",
  "services": {
    "database": { "status": "up", "latencyMs": 14 },
    "redis": { "status": "up", "latencyMs": 35 }
  }
}
```

---

## 6. Passwordless Authentication & Sessions

### `POST /api/auth/magic-link`
Generates a single-use, 15-minute SHA-256 hashed magic link token and dispatches a sign-in email via Resend.

#### Request Body
```json
{ "email": "trader@soltrace.io" }
```

### `GET /api/auth/verify?token=<rawToken>`
Atomically consumes a magic link token, creates a 30-day PostgreSQL session, sets the `soltrace_session` `httpOnly` cookie, and redirects (or returns JSON when `json=true` or `Accept: application/json`).

### `GET /api/auth/me`
Returns `{ authenticated, user }` including `plan`, `telegram`, `telegramChatId`, and `watchedCount`.

### `POST /api/auth/logout`
Invalidates the active session token in PostgreSQL and clears the `soltrace_session` cookie.

### `DELETE /api/user/delete` (also `POST`)
1-click account and data deletion: deletes magic link tokens, cascades `Session`, `WatchedWallet`, `AlertRule`, and `AlertEvent` records, clears `soltrace_session`, and preserves anonymous historical ledger snapshots (`Wallet.ownerId` set to `null`).

---

## 7. Watchlist Management

### `GET /api/watchlist`
Requires authentication. Returns the user's watched wallets (`{ wallets, totalCount, plan, freeLimit }`) enriched with latest deterministic score, score delta from prior snapshot (`+X`, `-X`, `0`), and valuation.

### `POST /api/watchlist`
Requires authentication. Validates Base58 address, triggers portfolio ingestion if uncached, and adds the wallet to the watchlist. Enforces the **Free tier 3-wallet limit** (`403 Forbidden` with `code: "WATCHLIST_LIMIT_REACHED"`).

#### Request Body
```json
{ "address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", "label": "Treasury" }
```

### `DELETE /api/watchlist/:id`
Requires authentication. Removes a watched wallet by either its `WatchedWallet.id` or Base58 `address`.

---

## 8. Alert Rules & Notification History

### `GET /api/alerts/rules`
Requires authentication. Lists configured alert rules (filterable by `?address=` or `?walletId=`).

### `POST /api/alerts/rules`
Requires authentication. Creates or updates an alert rule for a wallet across the 6 supported triggers:
- `SCORE_DROP` (`1–50` points)
- `CONCENTRATION` (`10–100%`)
- `NEW_LARGE_TOKEN` (`1–100%`)
- `VALUE_MOVE` (`5–500%`)
- `LIQUIDITY` (`1–100` score or coverage ratio)
- `DUST_GROWTH` (`1–10000` tokens)

#### Request Body
```json
{
  "walletAddress": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "kind": "SCORE_DROP",
  "threshold": 8,
  "channel": "EMAIL",
  "cooldownHours": 24
}
```

### `PATCH /api/alerts/rules/:id` & `DELETE /api/alerts/rules/:id`
Requires authentication. Updates `active`, `threshold`, `channel`, or `cooldownHours`, or deletes a rule owned by the session user.

### `GET /api/alerts/history`
Requires authentication. Returns recent `AlertEvent` delivery logs (`?limit=30&walletId=`).

---

## 9. Telegram Bot Webhook & 1-Click Unsubscribe

### `POST /api/telegram/webhook`
Receives Telegram Bot API updates supporting `/start [linkToken]`, `/score <address>`, `/watch <address>`, `/alerts`, `/mute <hours>`, and `/stop`.

### `GET /api/unsubscribe?token=<unsubscribeToken>` (also `POST`)
1-click unsubscribe without requiring login. Marks `User.unsubscribed = true` and suppresses all alert notifications and Monday weekly digests.

---

## 10. Serverless Scheduler Cron Endpoint

### `POST /api/cron/tick` (also `GET`)
Triggers `runWatchlistSchedulerCycle()` and Monday 08:00 UTC `runWeeklyDigestCycle()` without a persistent BullMQ worker container (enabling \$0/mo serverless deployments).

- **Authentication**: Requires `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
- **Query Parameters**: `?forceDigest=true` forces weekly digest evaluation outside the Monday 08:00 UTC window.

