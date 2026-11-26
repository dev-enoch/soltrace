import { ImageResponse } from "next/og";
import { isValidAddress } from "@/lib/base58";
import { prisma } from "@/lib/prisma";
import { ingestWallet } from "@/lib/ingest";

export const runtime = "nodejs";

const BAND_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  A: { bg: "#064e3b", text: "#34d399", border: "#059669" }, // Emerald
  B: { bg: "#065f46", text: "#6ee7b7", border: "#10b981" }, // Green
  C: { bg: "#78350f", text: "#fcd34d", border: "#d97706" }, // Amber
  D: { bg: "#7c2d12", text: "#fdba74", border: "#ea580c" }, // Orange
  F: { bg: "#7f1d1d", text: "#fca5a5", border: "#dc2626" }, // Red
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ address: string }> }
) {
  const { address } = await params;
  // Handle optional .png suffix in URL (e.g. /api/badge/:address.png)
  const cleanAddress = (address ? decodeURIComponent(address).trim() : "").replace(
    /\.png$/i,
    ""
  );

  let score = 75;
  let band = "B";
  let isValid = isValidAddress(cleanAddress);

  if (isValid) {
    try {
      let wallet = await prisma.wallet.findUnique({
        where: { address: cleanAddress },
        include: {
          snapshots: {
            orderBy: { takenAt: "desc" },
            take: 1,
            include: { score: true },
          },
        },
      });

      if (!wallet || wallet.snapshots.length === 0 || !wallet.snapshots[0].score) {
        const ingestRes = await ingestWallet(cleanAddress);
        if (ingestRes.score && ingestRes.score.status === "scored") {
          score = ingestRes.score.total;
          band = ingestRes.score.band;
        }
      } else {
        const latestScore = wallet.snapshots[0].score;
        if (latestScore) {
          score = latestScore.total;
          band = latestScore.band;
        }
      }
    } catch {
      // Fallback to default rendering if DB temporarily busy
    }
  }

  const bandStyle = BAND_COLORS[band] || BAND_COLORS.C;
  const truncated =
    cleanAddress.length > 10
      ? `${cleanAddress.slice(0, 4)}...${cleanAddress.slice(-4)}`
      : cleanAddress;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 24px",
          backgroundColor: "#0f071b",
          border: "2px solid #581c87",
          borderRadius: "16px",
          fontFamily: "sans-serif",
          color: "white",
        }}
      >
        {/* Left Side: Brand & Wallet */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "8px",
                backgroundColor: "#9333ea",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: "900",
                fontSize: "16px",
              }}
            >
              S
            </div>
            <span style={{ fontSize: "16px", fontWeight: "bold", letterSpacing: "1px" }}>
              SOLTRACE
            </span>
          </div>
          <span style={{ fontSize: "12px", color: "#c084fc", fontFamily: "monospace" }}>
            {isValid ? truncated : "Invalid Address"}
          </span>
        </div>

        {/* Right Side: Score & Band */}
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <span style={{ fontSize: "11px", color: "#a855f7", textTransform: "uppercase" }}>
              Risk Score
            </span>
            <span style={{ fontSize: "28px", fontWeight: "900", color: "#34d399" }}>
              {score}
              <span style={{ fontSize: "14px", color: "#9ca3af", fontWeight: "normal" }}>
                /100
              </span>
            </span>
          </div>

          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "12px",
              backgroundColor: bandStyle.bg,
              border: `2px solid ${bandStyle.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: "900",
              color: bandStyle.text,
            }}
          >
            {band}
          </div>
        </div>
      </div>
    ),
    {
      width: 440,
      height: 120,
    }
  );
}
