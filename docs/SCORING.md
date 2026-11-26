# Soltrace Risk Scoring Methodology (v1.0.0)

This document provides the mathematical specification and rationale for the Soltrace 0–100 deterministic wallet risk scoring engine.

---

## 1. Core Principles

1. **Pure & Deterministic**: The risk score is 100% computed from on-chain and verifiable liquidity data. Given identical holdings, prices, and history, the algorithm yields the exact same floating-point result to 0.1 precision.
2. **Zero Generative Scoring**: Large Language Models (LLMs) **never** calculate, adjust, or override risk scores. LLMs exclusively provide plain-English commentary on pre-computed factors.
3. **Hard Coverage Guard**: If less than 60% of a portfolio's gross valuation can be priced via verified decentralized liquidity pools (Jupiter v2 / DEXes), Soltrace **refuses to score** (`insufficient_data`), preventing hallucinated valuations.
4. **Monotonic Sensitivity**: Higher single-asset concentration, higher memecoin/unverified exposure, and higher dust clutter strictly reduce the score.

---

## 2. High-Level Formula

The overall Soltrace Risk Score is a weighted linear combination of five normalized sub-scores, bounded in `[0, 100]`:

$$\text{Risk Score} = 0.30 \times C + 0.25 \times L + 0.20 \times M + 0.15 \times Q + 0.10 \times S$$

Where:
- **$C$ = Concentration Sub-Score (30%)**
- **$L$ = Liquidity Sub-Score (25%)**
- **$M$ = Composition Sub-Score (20%)**
- **$Q$ = Quality Sub-Score (15%)**
- **$S$ = Stability Sub-Score (10%)**

---

## 3. Sub-Score Formulations

### 3.1. Concentration ($C$, 30% Weight)

Concentration evaluates how vulnerable a portfolio is to the drawdown of one or a few positions.

$$C = 0.35 \times C_1 + 0.30 \times C_2 + 0.25 \times C_3 + 0.10 \times C_4$$

- **$C_1$: Top Position % (35%)**:
  $$\text{topPct} \le 15\% \implies 100$$
  $$\text{topPct} \ge 80\% \implies 0$$
  $$\text{Linear Interpolation in } (15\%, 80\%)$$
- **$C_2$: Top 3 Positions % (30%)**:
  $$\text{top3Pct} \le 40\% \implies 100$$
  $$\text{top3Pct} \ge 95\% \implies 0$$
- **$C_3$: Herfindahl-Hirschman Index ($HHI$, 25%)**:
  $$HHI = \sum_{i} s_i^2 \quad (s_i \in [0, 100])$$
  $$HHI \le 1500 \implies 100$$
  $$HHI \ge 7000 \implies 0$$
- **$C_4$: Stablecoin Buffer (10%)**:
  $$\text{stablePct} \ge 25\% \implies 100$$
  $$\text{stablePct} = 0\% \implies 40$$

---

### 3.2. Liquidity ($L$, 25% Weight)

Liquidity measures the depth and exitability of the portfolio's assets in decentralized markets.

$$L = 0.40 \times L_1 + 0.35 \times L_2 + 0.25 \times L_3$$

- **$L_1$: Pricing & Liquidity Coverage Ratio (40%)**:
  Calculated as the percentage of holdings priced via Jupiter.
  $$\text{coverage} = 100\% \implies 100$$
  $$\text{coverage} \le 60\% \implies 0$$
- **$L_2$: Unquoted / Illiquid Asset Penalty (35%)**:
  Evaluates the proportion of assets trading below \$10,000 global DEX liquidity.
- **$L_3$: Dust Congestion Drag (25%)**:
  Penalizes wallets hoarded with dozens or hundreds of sub-\$0.01 unspendable token accounts.
  $$\text{dustCount} \le 2 \implies 100$$
  $$\text{dustCount} \ge 50 \implies 0$$

---

### 3.3. Composition ($M$, 20% Weight)

Composition analyzes the structural nature of assets (Stables, LSTs, Bluechips, vs Memecoins).

$$M = 0.35 \times M_1 + 0.30 \times M_2 + 0.20 \times M_3 + 0.15 \times M_4$$

- **$M_1$: Memecoin Share (35%)**:
  Tracks exposure to tokens classified as memecoins or speculative tokens.
  $$\text{memePct} = 0\% \implies 100$$
  $$\text{memePct} \ge 60\% \implies 0$$
- **$M_2$: Long-Tail / Unlisted Share (30%)**:
  Measures assets not recognized on the Top 300 Token Allowlist.
- **$M_3$: Spam Token Account Ratio (20%)**:
  Assesses unsolicited airdrops and spam tokens.
- **$M_4$: Stable & LST Allocation Floor (15%)**:
  Rewards productive and capital-preserving assets (USDC, USDT, USDY, JitoSOL, mSOL, bSOL).
  $$\text{safePct} \ge 40\% \implies 100$$
  $$\text{safePct} = 0\% \implies 30$$

---

### 3.4. Quality ($Q$, 15% Weight)

Quality evaluates token standard compliance, program audits, and institutional maturity.

$$Q = 0.35 \times Q_1 + 0.30 \times Q_2 + 0.20 \times Q_3 + 0.15 \times Q_4$$

- **$Q_1$: Verifiable Liquidity Breadth (35%)**
- **$Q_2$: Verified Token Programs (30%)**:
  Adherence to official SPL Token Program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) and Token-2022 (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`).
- **$Q_3$: Allowlist Alignment (20%)**:
  Portfolio weight allocated to verified Top 300 Solana assets.
- **$Q_4$: Token Maturity & Age (15%)**:
  Penalizes tokens launched within the past 48 hours without sustained on-chain history.

---

### 3.5. Stability ($S$, 10% Weight)

Stability tracks longitudinal wallet behavior across snapshots.

$$S = 0.45 \times S_1 + 0.40 \times S_2 + 0.15 \times S_3$$

- **$S_1$: Historical Score Volatility**:
  $$\sigma \le 3.0 \implies 100, \quad \sigma \ge 25.0 \implies 0$$
- **$S_2$: Portfolio Turnover**:
  Measures asset churn between consecutive snapshots.
- **$S_3$: Top-1 Position Drift**:
  Tracks rapid re-allocations or sudden liquidation of the primary holding.

*(For wallets without prior snapshots, $S$ defaults to a neutral baseline of 60).*

---

## 4. Letter Band Classifications

| Band | Score Range | Classification | Description |
| :---: | :---: | :---: | :--- |
| **A** | **85 – 100** | Prime / Institutional | Exceptional diversification, verified liquid bluechips, strong stablecoin/LST cushion. |
| **B** | **70 – 84** | Moderate Risk | Healthy portfolio balance, established DeFi tokens, minor single-asset bias. |
| **C** | **55 – 69** | Elevated Exposure | Single-asset concentration drag (e.g. 100% SOL/USDC) or moderate speculative allocation. |
| **D** | **40 – 54** | High Risk | High concentration, heavy memecoin exposure, illiquid long-tail tokens, or dust drag. |
| **F** | **0 – 39** | Critical Risk | Severe risk profile. Congested spam wallets, distressed microcaps, or pure memecoin rugs. |

---

## 5. Algorithmic Drivers

Every computed score identifies the **top 3 factor drivers** that either boosted or penalized the total:
1. Calculates deviation of each factor from the neutral baseline ($50$).
2. Multiplies by the factor's composite weight.
3. Selects the 3 largest absolute contributors.
4. Generates a plain-English explanatory message explaining the on-chain cause.

---

## 6. Coverage Guard (`insufficient_data`)

When $\text{pricedPct} < 60\%$:
- The engine aborts calculation and returns `status: "insufficient_data"`.
- Soltrace refuses to fabricate or interpolate values for unverified long-tail tokens lacking decentralized exchange liquidity.
