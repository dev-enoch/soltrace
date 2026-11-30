"use client";

import { SyntheticEvent, useState, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { isValidAddress } from "@/lib/base58";
import About from "@/components/about";
import Support from "@/components/support";
import AuthModal from "@/components/auth-modal";
import WatchlistDrawer from "@/components/watchlist-drawer";
import {
  Shield,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Layers,
  PieChart,
  Activity,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  RefreshCw,
  Code2,
  X,
  Bookmark,
  BookmarkCheck,
  User as UserIcon,
  LogOut,
} from "lucide-react";

interface IngestHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  logoUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  decimals: number;
  pct: number;
  isDust: boolean;
}

interface ScoreDriver {
  factor: string;
  category: "concentration" | "liquidity" | "composition" | "quality" | "stability";
  impact: "positive" | "negative";
  magnitude: number;
  message: string;
}

interface ScoreSubscores {
  concentration: number;
  liquidity: number;
  composition: number;
  quality: number;
  stability: number;
}

interface ScoreRawInputs {
  topPositionPct?: number;
  top3Pct?: number;
  top5Pct?: number;
  hhi?: number;
  tokenCount?: number;
  unlistedCount?: number;
  dustCount?: number;
  dustDragPct?: number;
  stablecoinPct?: number;
  lstPct?: number;
  memecoinPct?: number;
  verifiedProgramPct?: number;
  allowlistPct?: number;
  pricedPct?: number;
  totalUsd?: number;
}

interface ScoreData {
  scoreVersion: string;
  total: number;
  band: "A" | "B" | "C" | "D" | "F";
  subscores: ScoreSubscores;
  drivers: ScoreDriver[];
  rawInputs?: ScoreRawInputs;
  status: "scored" | "insufficient_data";
}

interface UserProfile {
  id: string;
  email: string | null;
  plan: string;
  watchedCount: number;
}

interface WalletApiResponse {
  address: string;
  cached: boolean;
  snapshot: {
    id: string;
    takenAt: string;
    slot: string | number;
    totalUsd: number;
    pricedPct: number;
    truncated: boolean;
    holdings: IngestHolding[];
    other: {
      count: number;
      valueUsd: number;
    };
  };
  score: ScoreData | null;
  scoreStatus: string;
}

const BAND_DETAILS: Record<
  string,
  {
    label: string;
    description: string;
    textColor: string;
    bgColor: string;
    borderColor: string;
    badgeBg: string;
  }
> = {
  A: {
    label: "Tier A: Institutional Prime",
    description: "Low risk, exceptional diversification & high bluechip quality.",
    textColor: "text-emerald-400",
    bgColor: "bg-emerald-950/40",
    borderColor: "border-emerald-500/50",
    badgeBg: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
  B: {
    label: "Tier B: Moderate Risk",
    description: "Balanced portfolio with solid liquidity and established tokens.",
    textColor: "text-green-400",
    bgColor: "bg-green-950/40",
    borderColor: "border-green-500/50",
    badgeBg: "bg-green-500/20 text-green-300 border-green-500/40",
  },
  C: {
    label: "Tier C: Elevated Exposure",
    description: "Moderate risk driven by single-asset concentration or low stable floor.",
    textColor: "text-amber-400",
    bgColor: "bg-amber-950/40",
    borderColor: "border-amber-500/50",
    badgeBg: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  D: {
    label: "Tier D: High Risk",
    description: "High concentration, illiquid long-tail tokens, or heavy meme exposure.",
    textColor: "text-orange-400",
    bgColor: "bg-orange-950/40",
    borderColor: "border-orange-500/50",
    badgeBg: "bg-orange-500/20 text-orange-300 border-orange-500/40",
  },
  F: {
    label: "Tier F: Critical Risk",
    description: "Extreme risk profile. Pure speculative meme drag, dust congestion, or distressed assets.",
    textColor: "text-rose-400",
    bgColor: "bg-rose-950/40",
    borderColor: "border-rose-500/50",
    badgeBg: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  },
};

export default function Home() {
  const [wallet, setWallet] = useState("");
  const [result, setResult] = useState<WalletApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<string>("Initializing...");
  const [error, setError] = useState<string>("");
  const [copiedShare, setCopiedShare] = useState(false);
  const [showMath, setShowMath] = useState(false);
  const [showEmbedModal, setShowEmbedModal] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [narration, setNarration] = useState<string | null>(null);
  const [loadingNarration, setLoadingNarration] = useState(false);

  // Auth & Watchlist UI State
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    email: string | null;
    plan: string;
    watchedCount: number;
  } | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showWatchlistDrawer, setShowWatchlistDrawer] = useState(false);
  const [watchedSet, setWatchedSet] = useState<Set<string>>(new Set());
  const [watchingCurrent, setWatchingCurrent] = useState(false);

  const fetchUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      if (data.authenticated && data.user) {
        setCurrentUser(data.user);
        const wlRes = await fetch("/api/watchlist");
        if (wlRes.ok) {
          const wlData = await wlRes.json();
          const addrs = new Set<string>(
            (wlData.wallets || []).map((w: { address: string }) => w.address)
          );
          setWatchedSet(addrs);
        }
      } else {
        setCurrentUser(null);
        setWatchedSet(new Set());
      }
    } catch {
      setCurrentUser(null);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      try {
        const res = await fetch("/api/auth/me");
        const data = await res.json();
        if (ignore) return;
        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
          const wlRes = await fetch("/api/watchlist");
          if (wlRes.ok && !ignore) {
            const wlData = await wlRes.json();
            const addrs = new Set<string>(
              (wlData.wallets || []).map((w: { address: string }) => w.address)
            );
            setWatchedSet(addrs);
          }
        } else {
          setCurrentUser(null);
          setWatchedSet(new Set());
        }
      } catch {
        if (!ignore) {
          setCurrentUser(null);
        }
      }
    };
    void init();
    return () => {
      ignore = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setCurrentUser(null);
      setWatchedSet(new Set());
    } catch {
      // Ignore
    }
  };

  const handleToggleWatchCurrent = async () => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    if (!result) return;

    const isWatched = watchedSet.has(result.address);
    setWatchingCurrent(true);

    try {
      if (isWatched) {
        const res = await fetch(
          `/api/watchlist/${encodeURIComponent(result.address)}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          setWatchedSet((prev) => {
            const next = new Set(prev);
            next.delete(result.address);
            return next;
          });
          setCurrentUser((prev) =>
            prev
              ? { ...prev, watchedCount: Math.max(0, prev.watchedCount - 1) }
              : null
          );
        }
      } else {
        const res = await fetch("/api/watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: result.address }),
        });
        const data = await res.json();
        if (res.ok) {
          setWatchedSet((prev) => new Set(prev).add(result.address));
          setCurrentUser((prev) =>
            prev ? { ...prev, watchedCount: prev.watchedCount + 1 } : null
          );
        } else {
          setError(data.error || "Failed to add wallet to watchlist.");
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setWatchingCurrent(false);
    }
  };

  const handleSelectFromWatchlist = (addr: string) => {
    setWallet(addr);
    const queryUrl = `/api/wallet/${encodeURIComponent(addr)}`;
    setLoading(true);
    setError("");
    setNarration(null);
    fetch(queryUrl)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) throw new Error(data.error);
        setResult(data);
        if (data.score && data.scoreStatus === "scored") {
          fetchNarration(addr, data.score);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };


  const analyzeData = async (event?: SyntheticEvent, force = false) => {
    if (event) event.preventDefault();
    const trimmed = wallet.trim();

    if (!trimmed) {
      setError("Please enter a Solana wallet address.");
      setResult(null);
      return;
    }

    if (!isValidAddress(trimmed)) {
      setError(
        "Invalid Solana wallet address. Please enter a valid 32-44 character Base58 address."
      );
      setResult(null);
      return;
    }

    setLoading(true);
    setError("");
    setNarration(null);
    setLoadingStep("Fetching on-chain assets via Helius DAS...");

    try {
      const stepTimer1 = setTimeout(() => {
        setLoadingStep("Pricing tokens via Jupiter Price API...");
      }, 1100);

      const stepTimer2 = setTimeout(() => {
        setLoadingStep("Computing deterministic Risk Score v1 (5 sub-scores)...");
      }, 2200);

      const queryUrl = `/api/wallet/${encodeURIComponent(trimmed)}${
        force ? "?fresh=true" : ""
      }`;
      const res = await fetch(queryUrl);
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Error: ${res.status}`);
      }

      setResult(data);

      // Trigger narration in background if scored
      if (data.score && data.scoreStatus === "scored") {
        fetchNarration(trimmed, data.score);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Unable to analyze wallet";
      setError(msg);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchNarration = async (address: string, score: ScoreData) => {
    setLoadingNarration(true);
    try {
      const res = await fetch("/api/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          total: score.total,
          band: score.band,
          subscores: score.subscores,
          drivers: score.drivers,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.narration) {
          setNarration(data.narration);
        }
      }
    } catch {
      // Graceful offline fallback
    } finally {
      setLoadingNarration(false);
    }
  };

  const copyShareLink = () => {
    if (!result) return;
    const shareUrl = `${window.location.origin}/api/badge/${encodeURIComponent(
      result.address
    )}.png`;

    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    });
  };

  const copyMarkdownSnippet = () => {
    if (!result) return;
    const snippet = `[![Soltrace Risk Score](${window.location.origin}/api/badge/${result.address}.png)](${window.location.origin}/wallet/${result.address})`;
    navigator.clipboard.writeText(snippet).then(() => {
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2000);
    });
  };

  const copyHtmlSnippet = () => {
    if (!result) return;
    const snippet = `<a href="${window.location.origin}/wallet/${result.address}"><img src="${window.location.origin}/api/badge/${result.address}.png" alt="Soltrace Risk Score" /></a>`;
    navigator.clipboard.writeText(snippet).then(() => {
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 2000);
    });
  };

  const band = result?.score?.band || "C";
  const bandStyle = BAND_DETAILS[band] || BAND_DETAILS.C;

  return (
    <>
      {/* Navigation Bar */}
      <header className="p-4 fixed w-full top-0 flex z-50 justify-between items-center overflow-hidden px-6 md:px-20 bg-clip-padding backdrop-filter backdrop-blur-md bg-opacity-40 bg-purple-950 border-b border-purple-800/40">
        <Link href="/" className="flex gap-2 items-center justify-center">
          <Image
            src="/logo.jpg"
            width={40}
            height={40}
            alt="Soltrace logo"
            className="h-10 w-10 rounded-md object-cover"
            priority
          />
          <span className="text-white text-lg font-bold tracking-wider">
            SOLTRACE
          </span>
        </Link>
        <nav aria-label="Main Navigation">
          <ul className="flex space-x-2 md:space-x-3 items-center">
            <li>
              <button
                type="button"
                onClick={() => setShowWatchlistDrawer(true)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-purple-900/80 hover:bg-purple-800 border border-purple-700/70 text-purple-200 hover:text-white flex items-center gap-1.5 transition-colors"
              >
                <Bookmark className="h-3.5 w-3.5 text-purple-300" />
                <span>Watchlist</span>
                {currentUser && (
                  <span className="px-1.5 py-0.2 rounded-full bg-purple-700 text-[10px] text-white font-mono">
                    {currentUser.watchedCount}
                  </span>
                )}
              </button>
            </li>
            {currentUser ? (
              <li className="flex items-center gap-1.5">
                <span className="text-xs text-purple-300 hidden md:inline max-w-[120px] truncate font-mono">
                  {currentUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg text-purple-400 hover:text-white hover:bg-purple-900/60 transition-colors"
                  title="Sign Out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </li>
            ) : (
              <li>
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-600 text-white flex items-center gap-1.5 transition-colors"
                >
                  <UserIcon className="h-3.5 w-3.5" />
                  Sign In
                </button>
              </li>
            )}
            <li>
              <About />
            </li>
            <li>
              <Support />
            </li>
          </ul>
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="px-4 md:px-12 text-white flex justify-center w-full flex-col gap-6 pt-28 pb-16 max-w-5xl mx-auto">
        <section className="text-center flex flex-col justify-center gap-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-900/60 border border-purple-700/50 text-xs text-purple-200 w-fit mx-auto">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Deterministic Risk Engine v1.0.0 Active
          </div>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight">
            Analyse Solana Wallet Holdings &amp; Risk
          </h1>
          <p className="text-base md:text-lg text-purple-200 max-w-2xl mx-auto">
            Pure mathematical portfolio scoring. Concentration, liquidity, composition, quality, and stability without black-box hallucination.
          </p>

          {/* Wallet Input Form */}
          <form
            onSubmit={(e) => analyzeData(e, false)}
            className="w-full flex flex-col sm:row border-2 rounded-xl overflow-hidden border-purple-600/70 bg-purple-950/80 shadow-lg mt-2 focus-within:border-purple-400 transition-colors sm:flex-row"
          >
            <input
              type="text"
              value={wallet}
              onChange={(e) => {
                setWallet(e.target.value);
                if (error) setError("");
              }}
              className="flex-1 p-4 bg-transparent text-purple-100 placeholder-purple-400 outline-none text-base"
              placeholder="Paste any Solana address (e.g. 9WzD... or So11...)"
              autoComplete="off"
              spellCheck="false"
            />
            <button
              disabled={loading}
              type="submit"
              className="bg-purple-600 hover:bg-purple-500 disabled:bg-purple-800 text-white font-semibold px-8 py-4 transition-colors flex items-center justify-center min-w-[140px]"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="animate-spin h-4 w-4 text-white" />
                  Scoring...
                </span>
              ) : (
                "Analyse"
              )}
            </button>
          </form>

          {/* Error Banner */}
          {error && (
            <div className="p-3 bg-red-950/70 border border-red-500/50 rounded-lg text-red-200 text-sm text-left flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-red-400">Error: </span>
                <span>{error}</span>
              </div>
            </div>
          )}
        </section>

        {/* Loading Progress State */}
        {loading && (
          <div className="p-6 bg-purple-950/40 border border-purple-800/60 rounded-xl flex flex-col items-center gap-3 animate-pulse">
            <div className="h-2 w-full max-w-md bg-purple-900 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-400 rounded-full animate-indeterminate" />
            </div>
            <div className="text-sm text-purple-200 font-medium">
              {loadingStep}
            </div>
          </div>
        )}

        {/* Results Container */}
        {result && (
          <div className="flex flex-col gap-6">
            {/* 1. SCORE HERO CARD */}
            <section
              className={`p-6 md:p-8 rounded-2xl border ${bandStyle.borderColor} ${bandStyle.bgColor} backdrop-blur-md shadow-2xl flex flex-col gap-6 transition-all`}
            >
              {/* Header row: Status badges & action shortcuts */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-800/40 pb-4">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-purple-300" />
                  <span className="text-xs uppercase font-bold tracking-wider text-purple-300">
                    Soltrace Risk Scorecard
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-900/80 border border-purple-700/60 text-purple-200 font-mono">
                    v1.0.0
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full border ${
                      result.cached
                        ? "bg-purple-900/60 border-purple-700 text-purple-300"
                        : "bg-emerald-950/60 border-emerald-700 text-emerald-300"
                    }`}
                  >
                    {result.cached ? "Cached (30m)" : "Live Snapshot"}
                  </span>
                  <button
                    type="button"
                    onClick={() => analyzeData(undefined, true)}
                    className="text-xs px-2.5 py-1 rounded-full bg-purple-900/60 hover:bg-purple-800 border border-purple-700/60 text-purple-200 flex items-center gap-1 transition-colors"
                    title="Force live re-indexing"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmbedModal(true)}
                    className="text-xs px-2.5 py-1 rounded-full bg-purple-700 hover:bg-purple-600 border border-purple-500 text-white font-medium flex items-center gap-1 transition-colors"
                  >
                    <Code2 className="h-3 w-3" />
                    Embed Badge
                  </button>
                  <button
                    type="button"
                    onClick={copyShareLink}
                    className="text-xs px-2.5 py-1 rounded-full bg-purple-900/80 hover:bg-purple-800 border border-purple-700 text-purple-200 transition-colors"
                  >
                    {copiedShare ? "Copied Badge URL!" : "Share Badge"}
                  </button>
                </div>
              </div>

              {/* Main Score Hero Body */}
              {result.score && result.scoreStatus === "scored" ? (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  {/* Left Column: Number Gauge & Band Badge */}
                  <div className="md:col-span-5 flex flex-col items-center md:items-start gap-2">
                    <div className="text-xs uppercase tracking-widest text-purple-300 font-semibold">
                      Deterministic Risk Score
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span
                        className={`text-6xl md:text-7xl font-black tracking-tight ${bandStyle.textColor}`}
                      >
                        {result.score.total}
                      </span>
                      <span className="text-2xl text-purple-300 font-bold">/100</span>
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <div
                        className={`px-3 py-1 rounded-lg border text-sm font-black tracking-wider uppercase ${bandStyle.badgeBg}`}
                      >
                        BAND {result.score.band}
                      </div>
                      <span className="text-sm font-semibold text-purple-100">
                        {bandStyle.label}
                      </span>
                    </div>

                    <p className="text-xs text-purple-200 text-center md:text-left mt-2 leading-relaxed">
                      {bandStyle.description}
                    </p>
                  </div>

                  {/* Right Column: 5 Weighted Sub-Score Bars */}
                  <div className="md:col-span-7 flex flex-col gap-3 bg-purple-950/60 p-4 md:p-5 rounded-xl border border-purple-800/60">
                    <div className="text-xs font-bold uppercase tracking-wider text-purple-300 flex justify-between items-center">
                      <span>5 Risk Dimensions</span>
                      <span className="text-[11px] font-normal text-purple-400">
                        Weighted Total
                      </span>
                    </div>

                    {/* Subscore 1: Concentration (30%) */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-purple-200 flex items-center gap-1.5">
                          <PieChart className="h-3.5 w-3.5 text-purple-400" />
                          Concentration (30%)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400">
                            {(result.score.subscores.concentration * 0.3).toFixed(1)} pts
                          </span>
                          <span className="font-bold text-white w-8 text-right">
                            {result.score.subscores.concentration}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full bg-purple-900/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, result.score.subscores.concentration)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Subscore 2: Liquidity (25%) */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-purple-200 flex items-center gap-1.5">
                          <Activity className="h-3.5 w-3.5 text-purple-400" />
                          Liquidity (25%)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400">
                            {(result.score.subscores.liquidity * 0.25).toFixed(1)} pts
                          </span>
                          <span className="font-bold text-white w-8 text-right">
                            {result.score.subscores.liquidity}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full bg-purple-900/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, result.score.subscores.liquidity)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Subscore 3: Composition (20%) */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-purple-200 flex items-center gap-1.5">
                          <Layers className="h-3.5 w-3.5 text-purple-400" />
                          Composition (20%)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400">
                            {(result.score.subscores.composition * 0.2).toFixed(1)} pts
                          </span>
                          <span className="font-bold text-white w-8 text-right">
                            {result.score.subscores.composition}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full bg-purple-900/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, result.score.subscores.composition)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Subscore 4: Quality (15%) */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-purple-200 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-purple-400" />
                          Quality (15%)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400">
                            {(result.score.subscores.quality * 0.15).toFixed(1)} pts
                          </span>
                          <span className="font-bold text-white w-8 text-right">
                            {result.score.subscores.quality}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full bg-purple-900/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, result.score.subscores.quality)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Subscore 5: Stability (10%) */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-purple-200 flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-purple-400" />
                          Stability (10%)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400">
                            {(result.score.subscores.stability * 0.1).toFixed(1)} pts
                          </span>
                          <span className="font-bold text-white w-8 text-right">
                            {result.score.subscores.stability}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full bg-purple-900/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, result.score.subscores.stability)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* INSUFFICIENT DATA / UNPRICED GUARD */
                <div className="p-6 bg-amber-950/40 border border-amber-600/60 rounded-xl flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <AlertTriangle className="h-10 w-10 text-amber-400 shrink-0" />
                  <div className="flex flex-col gap-1">
                    <h3 className="text-lg font-bold text-amber-200">
                      Score Unavailable: Insufficient Price Coverage ({result.snapshot.pricedPct}% &lt; 60% Guard)
                    </h3>
                    <p className="text-xs text-amber-300/90 leading-relaxed">
                      Soltrace enforces an uncompromising guard: if less than 60% of a portfolio&apos;s assets can be priced with verifiable liquidity via Jupiter and decentralized DEXes, we refuse to calculate a score. We will not fabricate valuations for unverified long-tail tokens.
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* 2. TOP 3 RISK DRIVERS */}
            {result.score && result.score.drivers && result.score.drivers.length > 0 && (
              <section className="p-6 bg-purple-950/40 border border-purple-800/80 rounded-2xl flex flex-col gap-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="h-5 w-5 text-purple-400" />
                    <h2 className="text-base font-bold text-white">
                      Key Algorithmic Drivers (Top 3)
                    </h2>
                  </div>
                  <span className="text-xs text-purple-300">
                    Calculated deterministically from holdings
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {result.score.drivers.slice(0, 3).map((driver, idx) => {
                    const isPositive = driver.impact === "positive";
                    return (
                      <div
                        key={idx}
                        className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                          isPositive
                            ? "bg-emerald-950/30 border-emerald-500/40"
                            : "bg-rose-950/30 border-rose-500/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1 ${
                              isPositive
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                            }`}
                          >
                            {isPositive ? (
                              <>
                                <TrendingUp className="h-3 w-3" /> Positive Driver
                              </>
                            ) : (
                              <>
                                <TrendingDown className="h-3 w-3" /> Risk Drag
                              </>
                            )}
                          </span>
                          <span className="text-xs font-mono text-purple-300 uppercase">
                            {driver.category}
                          </span>
                        </div>

                        <p className="text-xs text-purple-100 leading-relaxed">
                          {driver.message}
                        </p>

                        <div className="text-[11px] text-purple-400 font-mono flex items-center justify-between pt-2 border-t border-purple-800/40">
                          <span>Factor Code:</span>
                          <span className="font-bold text-purple-200">
                            {driver.factor.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. AI COMMENTARY SECTION (Graceful server-side fallback) */}
            <section className="p-6 bg-purple-950/30 border border-purple-800/60 rounded-2xl flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Executive Risk Commentary
                  </h3>
                </div>
                <span className="text-[11px] text-purple-400">
                  Driven strictly by factor table
                </span>
              </div>

              {loadingNarration ? (
                <div className="flex items-center gap-2 text-xs text-purple-300 py-2">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-400" />
                  Generating deterministic narration...
                </div>
              ) : narration ? (
                <p className="text-sm text-purple-100 leading-relaxed italic bg-purple-900/20 p-4 rounded-xl border border-purple-800/40">
                  &ldquo;{narration}&rdquo;
                </p>
              ) : (
                <p className="text-xs text-purple-300 leading-relaxed">
                  Deterministic score is certified at{" "}
                  <span className="font-bold text-emerald-400">
                    {result.score ? `${result.score.total}/100` : "N/A"}
                  </span>
                  . Narration engine interprets purely algorithmic factor weights without altering scores.
                </p>
              )}
            </section>

            {/* 4. COLLAPSIBLE "SHOW THE MATH" PANEL */}
            <section className="bg-purple-950/40 border border-purple-800/70 rounded-2xl overflow-hidden shadow-xl transition-all">
              <button
                type="button"
                onClick={() => setShowMath(!showMath)}
                className="w-full p-5 flex items-center justify-between bg-purple-900/30 hover:bg-purple-900/50 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-purple-800/60 text-purple-200">
                    <Code2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Show the Math (Auditable Raw Inputs)
                    </h3>
                    <p className="text-xs text-purple-300">
                      Transparent mathematical breakdown — zero hallucination, 100% reproducible.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-purple-300 font-medium">
                  <span>{showMath ? "Hide Audit" : "View Audit"}</span>
                  {showMath ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </div>
              </button>

              {showMath && (
                <div className="p-6 border-t border-purple-800/60 flex flex-col gap-6">
                  {/* Formula banner */}
                  <div className="p-4 bg-purple-900/40 border border-purple-700/50 rounded-xl text-xs text-purple-200 flex flex-col gap-2 font-mono">
                    <div className="text-purple-300 font-bold uppercase tracking-wider text-[11px]">
                      Mathematical Formulation:
                    </div>
                    <div className="text-emerald-300 font-bold">
                      Risk Score = (0.30 × C) + (0.25 × L) + (0.20 × M) + (0.15 × Q) + (0.10 × S)
                    </div>
                    <div className="text-purple-400 text-[11px]">
                      Where C=Concentration, L=Liquidity, M=Composition, Q=Quality, S=Stability. Bounded in [0, 100].
                    </div>
                  </div>

                  {/* Raw Inputs Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Top Position %</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.topPositionPct ??
                          (result.snapshot.holdings[0]?.pct || 0)}
                        %
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Top 3 Concentration</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.top3Pct ??
                          Math.round(
                            result.snapshot.holdings
                              .slice(0, 3)
                              .reduce((acc, h) => acc + h.pct, 0) * 10
                          ) / 10}
                        %
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">HHI Concentration</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.hhi ?? "Calculated"}
                        <span className="text-[10px] text-purple-400 ml-1">/ 10,000</span>
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Priced Asset Ratio</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.snapshot.pricedPct}%
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Stablecoin Floor</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.stablecoinPct ?? 0}%
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">LST Staked Ratio</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.lstPct ?? 0}%
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Meme / Unlisted Ratio</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.score?.rawInputs?.memecoinPct ?? 0}%
                      </div>
                    </div>

                    <div className="p-3 bg-purple-900/30 rounded-lg border border-purple-800/40">
                      <div className="text-purple-400 text-[11px]">Dust Assets Count</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {result.snapshot.other.count} tokens
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* 5. PORTFOLIO HOLDINGS & DUST TABLE */}
            <section className="w-full flex flex-col gap-6 p-6 bg-purple-950/50 border border-purple-800/80 rounded-2xl shadow-xl">
              {/* Header with Total Value */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-purple-800/60 pb-4">
                <div>
                  <div className="text-xs uppercase tracking-wider text-purple-300">
                    Total Portfolio Value
                  </div>
                  <div className="text-3xl md:text-4xl font-extrabold text-emerald-400 mt-1">
                    ${result.snapshot.totalUsd.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs px-2.5 py-1 rounded-full bg-purple-900/60 border border-purple-700 text-purple-200">
                    {result.snapshot.pricedPct}% Priced
                  </span>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-purple-900/60 border border-purple-700 text-purple-200">
                    {result.snapshot.holdings.length} Assets Listed
                  </span>
                </div>
              </div>

              {/* Dust Assessment Indicator */}
              {result.snapshot.other.count > 0 && (
                <div className="p-4 bg-purple-900/30 border border-purple-700/40 rounded-xl text-sm text-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-white">Dust Assessment: </span>
                    Holding ${result.snapshot.other.valueUsd.toFixed(2)} spread across{" "}
                    {result.snapshot.other.count} token accounts under $0.01.
                  </div>
                  <span className="text-xs text-purple-400 shrink-0">
                    Aggregated to reduce noise
                  </span>
                </div>
              )}

              {/* Holdings List */}
              <div className="flex flex-col gap-3">
                <h3 className="text-base font-bold text-purple-100">
                  Top Holdings ({result.snapshot.holdings.length})
                </h3>

                {result.snapshot.holdings.length === 0 ? (
                  <div className="py-8 text-center text-purple-400 text-sm">
                    No non-dust token balances found in this wallet.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {result.snapshot.holdings.map((h) => (
                      <div
                        key={h.mint}
                        className="p-3 bg-purple-900/30 hover:bg-purple-900/50 transition-colors border border-purple-800/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3">
                          {h.logoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={h.logoUrl}
                              alt={h.symbol || "Token"}
                              className="w-8 h-8 rounded-full object-cover bg-purple-950"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-purple-800 flex items-center justify-center font-bold text-xs text-purple-200">
                              {(h.symbol || "T").slice(0, 3)}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-white flex items-center gap-2">
                              {h.symbol || "Unknown Token"}
                              <span className="text-xs font-normal text-purple-400">
                                {h.name}
                              </span>
                            </div>
                            <div className="text-xs text-purple-300">
                              {h.amount.toLocaleString(undefined, {
                                maximumFractionDigits: 4,
                              })}{" "}
                              {h.symbol}
                              {h.priceUsd !== null && (
                                <span className="text-purple-400 ml-1.5">
                                  @ ${h.priceUsd.toFixed(4)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-end justify-between sm:justify-center">
                          <div className="font-bold text-white text-base">
                            {h.valueUsd !== null
                              ? `$${h.valueUsd.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}`
                              : "Unpriced"}
                          </div>
                          <div className="text-xs text-emerald-400">
                            {h.pct > 0 ? `${h.pct}% of portfolio` : "<0.1%"}
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Aggregated Other Row */}
                    {result.snapshot.other.count > 0 && (
                      <div className="p-3 bg-purple-950/40 border border-dashed border-purple-800/60 rounded-xl flex justify-between items-center text-sm text-purple-300">
                        <span>
                          {result.snapshot.other.count.toLocaleString()} other tokens
                        </span>
                        <span className="font-semibold text-purple-200">
                          ${result.snapshot.other.valueUsd.toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Truncation Notice if Whale Wallet */}
              {result.snapshot.truncated && (
                <div className="p-3 bg-yellow-950/50 border border-yellow-700/50 rounded-xl text-xs text-yellow-200">
                  Notice: This wallet contains over 3,000 digital assets. Ingestion capped at 3,000 to maintain sub-second response times.
                </div>
              )}
            </section>
          </div>
        )}

        {/* EMBED BADGE MODAL */}
        {showEmbedModal && result && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-lg bg-purple-950 border border-purple-700/80 rounded-2xl shadow-2xl p-6 flex flex-col gap-5 relative">
              <button
                type="button"
                onClick={() => setShowEmbedModal(false)}
                className="absolute top-4 right-4 text-purple-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2">
                <Code2 className="h-5 w-5 text-purple-400" />
                <h3 className="text-lg font-bold text-white">Embed Score Badge</h3>
              </div>

              <p className="text-xs text-purple-300">
                Display this wallet&apos;s real-time risk score on GitHub READMEs, personal portfolios, or documentation.
              </p>

              {/* Badge Preview */}
              <div className="flex flex-col gap-2">
                <span className="text-xs uppercase font-semibold text-purple-400">
                  Live Badge Preview:
                </span>
                <div className="p-4 bg-purple-900/30 border border-purple-800 rounded-xl flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/badge/${result.address}.png`}
                    alt="Soltrace Score Badge"
                    className="max-w-full rounded-lg shadow-md"
                  />
                </div>
              </div>

              {/* Markdown Snippet */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs uppercase font-semibold text-purple-400">
                  Markdown:
                </span>
                <div className="relative">
                  <pre className="p-3 bg-purple-900/40 border border-purple-800 rounded-lg text-xs font-mono text-purple-200 overflow-x-auto">
                    {`[![Soltrace Risk Score](${typeof window !== "undefined" ? window.location.origin : ""}/api/badge/${result.address}.png)](${typeof window !== "undefined" ? window.location.origin : ""}/wallet/${result.address})`}
                  </pre>
                  <button
                    type="button"
                    onClick={copyMarkdownSnippet}
                    className="absolute top-2 right-2 p-1.5 rounded bg-purple-700 hover:bg-purple-600 text-white transition-colors"
                    title="Copy Markdown"
                  >
                    {copiedMarkdown ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* HTML Snippet */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs uppercase font-semibold text-purple-400">
                  HTML:
                </span>
                <div className="relative">
                  <pre className="p-3 bg-purple-900/40 border border-purple-800 rounded-lg text-xs font-mono text-purple-200 overflow-x-auto">
                    {`<a href="${typeof window !== "undefined" ? window.location.origin : ""}/wallet/${result.address}"><img src="${typeof window !== "undefined" ? window.location.origin : ""}/api/badge/${result.address}.png" alt="Soltrace Risk Score" /></a>`}
                  </pre>
                  <button
                    type="button"
                    onClick={copyHtmlSnippet}
                    className="absolute top-2 right-2 p-1.5 rounded bg-purple-700 hover:bg-purple-600 text-white transition-colors"
                    title="Copy HTML"
                  >
                    {copiedHtml ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Security & Trust Footer Notice */}
        <footer className="text-center text-xs text-purple-400 space-y-1 mt-4">
          <p>
            Soltrace operates strictly in read-only mode on public ledger data.
          </p>
          <p>
            We never request, store, or accept private keys, seed phrases, or wallet approvals.
          </p>
        </footer>
      </main>

      {/* Auth & Watchlist Modals / Drawers */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          fetchUser();
        }}
      />

      <WatchlistDrawer
        isOpen={showWatchlistDrawer}
        onClose={() => setShowWatchlistDrawer(false)}
        currentUser={currentUser}
        onSelectWallet={handleSelectFromWatchlist}
        onRequireAuth={() => {
          setShowWatchlistDrawer(false);
          setShowAuthModal(true);
        }}
      />
    </>
  );
}
