"use client";

import { useState } from "react";
import { Mail, Check, AlertCircle, X, Loader2 } from "lucide-react";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    setError("");
    setDevVerifyUrl(null);

    try {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to send magic link.");
      }

      setSent(true);
      if (data.verifyUrl) {
        setDevVerifyUrl(data.verifyUrl);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to send sign-in link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-purple-950 border border-purple-700/80 rounded-2xl shadow-2xl p-6 flex flex-col gap-5 relative text-white">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-purple-400 hover:text-white transition-colors"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-purple-900 border border-purple-700">
            <Mail className="h-5 w-5 text-purple-300" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Sign In to Soltrace</h3>
            <p className="text-xs text-purple-300">
              Passwordless &amp; read-only. We never ask for wallet signatures.
            </p>
          </div>
        </div>

        {sent ? (
          <div className="flex flex-col items-center text-center gap-3 py-4 bg-purple-900/30 border border-purple-800 rounded-xl p-4">
            <div className="h-10 w-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Check className="h-6 w-6" />
            </div>
            <h4 className="text-base font-bold text-emerald-300">
              Magic Link Sent!
            </h4>
            <p className="text-xs text-purple-200">
              We sent a 15-minute sign-in link to{" "}
              <span className="font-semibold text-white">{email}</span>. Click the link in your email to access your watchlist.
            </p>

            {devVerifyUrl && (
              <div className="mt-2 pt-2 border-t border-purple-800/60 w-full text-xs">
                <span className="text-purple-400 block mb-1">Development Shortcut:</span>
                <a
                  href={devVerifyUrl}
                  className="text-emerald-400 underline hover:text-emerald-300 break-all"
                >
                  Click here to complete sign-in
                </a>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                placeholder="treasury@dao.xyz or trader@solana.com"
                required
                className="p-3 bg-purple-900/40 border border-purple-700 rounded-xl text-white placeholder-purple-400 text-sm outline-none focus:border-purple-400 transition-colors"
              />
            </div>

            {error && (
              <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="bg-purple-600 hover:bg-purple-500 disabled:bg-purple-800 text-white font-semibold py-3 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm shadow-md"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending Link...
                </>
              ) : (
                "Send Magic Link"
              )}
            </button>

            <p className="text-[11px] text-purple-400 text-center">
              By continuing, you agree to Soltrace read-only monitoring. Zero seed phrases, zero gas approvals.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
