# Changelog

All notable changes to Soltrace are documented in this file.

## [0.4.0] - 2026-11-26 (Stage 3: Own the Number)

### Deterministic Risk Engine v1.0.0
- **Pure Scoring Core**: Implemented deterministic 0–100 risk scoring algorithm (`lib/score/v1.ts`) based on 5 dimensional sub-scores: Concentration (30%), Liquidity (25%), Composition (20%), Quality (15%), and Stability (10%).
- **17 Risk Factors**: Implemented pure factor calculation functions (`lib/score/factors.ts`) for C1–C4, L1–L3, M1–M4, Q1–Q4, and S1–S3 with strict bounds $[0, 100]$ and monotonic sensitivity.
- **Taxonomy & Allowlist Registries**: Added Solana token registries (`lib/score/taxonomy.ts`) for Stablecoins (USDC, USDT, USDY, PYUSD, etc.), Liquid Staking Tokens (JitoSOL, mSOL, bSOL, etc.), Memecoins, Verified SPL Token Programs, and Top 300 Token Allowlist.
- **Coverage Guard**: Enforced hard guard refusing to calculate scores when less than 60% of portfolio value has verifiable Jupiter/DEX liquidity (`insufficient_data`).
- **Driver Generator**: Deterministically extracts the top 3 risk factors driving the score up or dragging it down, with plain-English DeFi-native explanations.

### API & Persistence
- **Prisma & Ingest Integration**: Persists snapshot scores atomically in Neon Postgres via Prisma (`Score` model) and integrates score calculation into `lib/ingest.ts` and `worker/index.ts`.
- **Score Endpoint**: Deployed `/api/score/:address` returning latest score, 5 sub-scores, drivers, raw mathematical inputs, and up to 30 historical score snapshots.
- **Dynamic Score Badge**: Built `/api/badge/:address.png` (440×120 ImageResponse) for wallet embedding with band color-coding and address truncation.
- **Factor-Driven Narration**: Connected `/api/narrate` utilizing Google Gemini (`gemini-2.5-flash`) bounded strictly by the pre-computed factor table, with automatic fallback when unconfigured or timing out.

### User Interface Rebuild
- **Scorecard Hero**: Prominent 0–100 score gauge, letter band badges (A–F), and refresh action.
- **Sub-Score Bars**: 5 animated dimension bars showing raw score /100, weight %, weighted contribution, and level colors.
- **Top 3 Drivers**: Explanatory cards showing positive drivers vs risk drags with impact indicators.
- **Show the Math**: Collapsible raw inputs audit panel displaying HHI, top position %, stable floor %, priced %, and token counts.
- **Embed Modal**: 1-click Markdown and HTML badge snippet copying with live badge preview.

### Testing & Verification
- **Golden Fixtures**: Authored 10 golden fixtures covering Whale, Spec Worked Example, Pure Spam, Diversified Staker, and Sensitivity monotonicity.
- **20-Wallet Calibration**: Added full 20-archetype calibration suite (`lib/score/calibration.test.ts`) verifying score spread and band distributions. Total test suite expanded to 56 unit and calibration tests.
- **Methodology Documentation**: Published `docs/SCORING.md` detailing mathematical formulations, weights, and letter band definitions.

## [0.3.0] - 2026-11-14 (Stage 2: Own the Data)

### Core Architecture & Ingestion
- **Database & Persistence**: Initialized Neon Serverless PostgreSQL with Prisma ORM. Configured pooled connection with PgBouncer mode and direct connection for migrations. Authored schema with `Wallet`, `Snapshot`, `Holding`, `Score`, `PriceHistory`, `AlertRule`, `AlertEvent`, and `User`.
- **Helius DAS & RPC Client**: Built server-side Helius client supporting both native SOL balance and Digital Asset Standard (DAS) `getAssetsByOwner` with 3-page (3,000 asset) pagination cap.
- **Pricing Layer**: Implemented Jupiter Price API v2 integration with 60-second Redis caching, 100-mint chunking, exponential backoff retries, and 10x instant jump sanity guards.
- **Ingestion Service**: Built pure `lib/ingest.ts` service with 30-minute idempotency cache, strict token decimal normalization, dust classification (<$0.01 or unpriced <1 unit), and atomic snapshot transactions.
- **Queue & Worker Architecture**: Implemented BullMQ queues (`ingest`, `price`, `alert`) with Redis progress tracking and standalone `worker/index.ts` supporting graceful restart and shutdown.
- **Rate Limiting & Cost Guards**: Enforced per-address daily ceiling (20 checks/day) and global daily RPC credit budget (20,000 credits/day).
- **Observability**: Added `/api/health` monitoring endpoint (DB latency, Redis latency, version, and last ingest timestamp) and structured JSON logging.
- **User Interface Rebuild**: Rebuilt portfolio results with real-time value, priced percentage, top holdings, aggregated dust assessment indicator, dynamic progress skeleton, and Open Graph share card generator (`/api/og`).
- **Testing & Documentation**: Added 16 Vitest unit and fixture tests, authored `docs/API.md`, and established `docs/COST_MODEL.md`.

## [0.2.0] - 2026-11-13 (Stage 1: Stabilisation)

### Security & Compliance
- Removed all `NEXT_PUBLIC_*` credentials from client bundles.
- Decommissioned legacy QuickNode function endpoint and revoked exposed provider keys.
- Established server-side route `/api/narrate` with `GEMINI_API_KEY` containment.
- Implemented static bundle inspection in GitHub Actions to block secret leakage.
- Added comprehensive `SECURITY.md` detailing blast radius and security policies.

### Bug Fixes & Correctness
- Corrected address validation: Replaced broken 44-character check with Base58 32-byte public key decoding, properly handling System Program (32 chars) and Wrapped SOL (43 chars).
- Fixed landing page error state initialisation that previously rendered an error banner on initial visit.
- Removed hardcoded historical slot/block number constraints.
- Eliminated dead routes and unauthenticated webhooks (`app/newpage`, `app/api/webhook`).

### Performance & Bundle Optimisation
- Pruned unused dependencies (@mui/material, @mui/x-charts, @solana/wallet-adapter, @solflare-wallet/utl-sdk, axios, fs stub).
- Replaced client-side `@solana/web3.js` address validation with zero-dependency `lib/base58.ts`.
- Substantially reduced client bundle payload for sub-2s mobile loading.

### Engineering & Tooling
- Added Vitest test suite covering address validation edge cases.
- Configured GitHub Actions CI pipeline running linting, typechecks, tests, builds, and audit checks.
- Documented ADR 0001: Own the Data.
