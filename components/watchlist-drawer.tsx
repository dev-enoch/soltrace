"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Bookmark,
  Plus,
  Trash2,
  ExternalLink,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  X,
  Loader2,
  Lock,
  Sparkles,
} from "lucide-react";

interface WatchedWalletItem {
  id: string;
  address: string;
  label: string | null;
  createdAt: string;
  totalUsd: number;
  pricedPct: number;
  score: number | null;
  band: string | null;
  scoreDelta: number | null;
  scoreStatus: "scored" | "insufficient_data" | "pending";
  lastCheckedAt: string | null;
}

interface WatchlistDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectWallet: (address: string) => void;
  onOpenAuth?: () => void;
  onRequireAuth?: () => void;
  user?: {
    id: string;
    email?: string | null;
    plan: string;
    watchedCount: number;
  } | null;
  currentUser?: {
    id: string;
    email?: string | null;
    plan: string;
    watchedCount: number;
  } | null;
  currentAnalyzedAddress?: string;
}

const BAND_BADGES: Record<string, string> = {
  A: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  B: "bg-green-500/20 text-green-300 border-green-500/40",
  C: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  D: "bg-orange-500/20 text-orange-300 border-orange-500/40",
  F: "bg-rose-500/20 text-rose-300 border-rose-500/40",
};

export default function WatchlistDrawer({
  isOpen,
  onClose,
  onSelectWallet,
  onOpenAuth,
  onRequireAuth,
  user,
  currentUser,
  currentAnalyzedAddress,
}: WatchlistDrawerProps) {
  const activeUser = user || currentUser || null;
  const triggerAuth = onOpenAuth || onRequireAuth || (() => {});
  const [wallets, setWallets] = useState<WatchedWalletItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchWatchlist = useCallback(async () => {
    if (!activeUser) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/watchlist");
      if (res.ok) {
        const data = await res.json();
        setWallets(data.wallets || []);
      } else {
        throw new Error("Failed to load watchlist.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching watchlist.");
    } finally {
      setLoading(false);
    }
  }, [activeUser]);

  useEffect(() => {
    if (!isOpen || !activeUser) return;
    let ignore = false;
    fetch("/api/watchlist")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load watchlist.");
        return res.json();
      })
      .then((data) => {
        if (!ignore) {
          setWallets(data.wallets || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Error fetching watchlist.");
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [isOpen, activeUser]);

  if (!isOpen) return null;

  const handleAddWallet = async (addressToAdd: string, labelToAdd?: string) => {
    const trimmed = addressToAdd.trim();
    if (!trimmed) return;

    setAdding(true);
    setError("");

    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: trimmed,
          label: labelToAdd?.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to add wallet.");
      }

      setNewAddress("");
      setNewLabel("");
      await fetchWatchlist();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not add wallet.");
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteWallet = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/watchlist/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setWallets((prev) => prev.filter((w) => w.id !== id));
      } else {
        throw new Error("Failed to remove wallet.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not remove wallet.");
    } finally {
      setDeletingId(null);
    }
  };

  const isFreeLimitReached =
    activeUser?.plan === "FREE" && (wallets.length >= 3 || activeUser.watchedCount >= 3);

  const isCurrentWatched =
    currentAnalyzedAddress &&
    wallets.some((w) => w.address === currentAnalyzedAddress);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-purple-950 border-l border-purple-800 h-full p-6 flex flex-col gap-5 overflow-y-auto shadow-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-purple-800/60 pb-4">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-purple-400" />
            <h3 className="text-lg font-bold text-white">Portfolio Watchlist</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-purple-400 hover:text-white transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Auth Check */}
        {!activeUser ? (
          <div className="p-6 bg-purple-900/30 border border-purple-700/50 rounded-2xl flex flex-col items-center text-center gap-4 my-auto">
            <div className="h-12 w-12 rounded-full bg-purple-800 flex items-center justify-center text-purple-300">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-base font-bold text-white">
                Sign in to Track Portfolios
              </h4>
              <p className="text-xs text-purple-200 mt-1">
                Save your wallets, monitor risk score movements, and receive automatic delta notifications without connecting a wallet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                triggerAuth();
              }}
              className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg"
            >
              Sign In with Magic Link
            </button>
          </div>
        ) : (
          <>
            {/* User Plan & Limits Bar */}
            <div className="flex items-center justify-between p-3 bg-purple-900/40 border border-purple-800/80 rounded-xl text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-purple-200">
                  {activeUser.email}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    activeUser.plan === "PRO"
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      : "bg-purple-800 text-purple-300 border-purple-600"
                  }`}
                >
                  {activeUser.plan === "PRO" ? "PRO: Unlimited" : `FREE (${wallets.length}/3)`}
                </span>
              </div>
            </div>

            {/* Quick Add Currently Analyzed Wallet */}
            {currentAnalyzedAddress && !isCurrentWatched && !isFreeLimitReached && (
              <button
                type="button"
                onClick={() => handleAddWallet(currentAnalyzedAddress)}
                disabled={adding}
                className="p-3 bg-purple-900/60 hover:bg-purple-900 border border-purple-600/70 rounded-xl flex items-center justify-between text-xs text-purple-200 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-emerald-400" />
                  Watch current wallet:{" "}
                  <span className="font-mono text-white">
                    {currentAnalyzedAddress.slice(0, 4)}...
                    {currentAnalyzedAddress.slice(-4)}
                  </span>
                </span>
                <span className="text-[11px] font-bold text-emerald-400">
                  {adding ? "Adding..." : "+ Watch"}
                </span>
              </button>
            )}

            {/* Add Wallet Form */}
            {!isFreeLimitReached ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddWallet(newAddress, newLabel);
                }}
                className="flex flex-col gap-2 p-3 bg-purple-900/30 border border-purple-800 rounded-xl"
              >
                <div className="text-xs font-semibold text-purple-300">
                  Add Wallet to Watchlist:
                </div>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Solana Address (Base58)"
                  className="p-2.5 bg-purple-950/60 border border-purple-700 rounded-lg text-xs font-mono text-white placeholder-purple-400 outline-none focus:border-purple-400"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label (e.g. Treasury, Whale 1)"
                    className="flex-1 p-2 bg-purple-950/60 border border-purple-700 rounded-lg text-xs text-white placeholder-purple-400 outline-none focus:border-purple-400"
                  />
                  <button
                    type="submit"
                    disabled={adding || !newAddress.trim()}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:bg-purple-800 text-white font-semibold rounded-lg text-xs transition-colors shrink-0 flex items-center gap-1"
                  >
                    {adding ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                    Add
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-3 bg-purple-900/30 border border-purple-700 rounded-xl flex items-center justify-between text-xs text-purple-200">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  Free limit (3/3) reached.
                </span>
                <span className="text-[11px] text-purple-300 underline cursor-pointer">
                  Upgrade to Pro ($9/mo)
                </span>
              </div>
            )}

            {error && (
              <div className="p-2.5 bg-rose-950/60 border border-rose-500/40 rounded-lg text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Watched Wallets List */}
            <div className="flex flex-col gap-2.5 flex-1">
              <div className="text-xs font-bold uppercase tracking-wider text-purple-300 flex justify-between">
                <span>Watched Wallets ({wallets.length})</span>
                <span className="text-[11px] text-purple-400 font-normal">
                  Refreshed every {activeUser.plan === "PRO" ? "10m" : "60m"}
                </span>
              </div>

              {loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-purple-300">
                  <Loader2 className="h-4 w-4 animate-spin text-purple-400" />
                  Loading watched portfolios...
                </div>
              ) : wallets.length === 0 ? (
                <div className="py-12 px-4 border border-dashed border-purple-800/80 rounded-xl text-center text-xs text-purple-300 flex flex-col items-center gap-2">
                  <Bookmark className="h-6 w-6 text-purple-400" />
                  <p className="font-semibold text-white">
                    No watched wallets yet.
                  </p>
                  <p className="text-purple-400 text-[11px] max-w-[240px]">
                    Add any wallet above and we will tell you when its holdings or risk score change.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {wallets.map((w) => {
                    const bandBadge =
                      w.band && BAND_BADGES[w.band]
                        ? BAND_BADGES[w.band]
                        : "bg-purple-800 text-purple-300";

                    return (
                      <div
                        key={w.id}
                        className="p-3 bg-purple-900/30 hover:bg-purple-900/50 border border-purple-800/60 rounded-xl flex flex-col gap-2 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-bold text-white text-xs block">
                              {w.label || "Watched Wallet"}
                            </span>
                            <span className="font-mono text-[11px] text-purple-300">
                              {w.address.slice(0, 4)}...{w.address.slice(-4)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {w.scoreStatus === "scored" && w.score !== null ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-extrabold text-white">
                                  {w.score}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase ${bandBadge}`}
                                >
                                  {w.band}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-600/50 flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" />
                                Unpriced
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteWallet(w.id)}
                              disabled={deletingId === w.id}
                              className="text-purple-400 hover:text-rose-400 transition-colors p-1"
                              title="Remove from watchlist"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Bottom Row: Value, Delta & Analyze button */}
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-purple-800/40">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-emerald-400">
                              ${w.totalUsd.toLocaleString(undefined, {
                                maximumFractionDigits: 0,
                              })}
                            </span>

                            {/* Score Delta */}
                            {w.scoreDelta !== null && w.scoreDelta !== 0 && (
                              <span
                                className={`flex items-center text-[11px] font-bold ${
                                  w.scoreDelta > 0
                                    ? "text-emerald-400"
                                    : "text-rose-400"
                                }`}
                              >
                                {w.scoreDelta > 0 ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownRight className="h-3 w-3" />
                                )}
                                {w.scoreDelta > 0 ? `+${w.scoreDelta}` : w.scoreDelta}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onSelectWallet(w.address);
                              onClose();
                            }}
                            className="text-purple-300 hover:text-white font-medium flex items-center gap-1 text-[11px] transition-colors"
                          >
                            Analyze
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
