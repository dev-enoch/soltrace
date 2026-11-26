import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const TIMEOUT_MS = 3000;

interface NarrateRequestBody {
  address?: string;
  total?: number;
  band?: string;
  subscores?: {
    concentration: number;
    liquidity: number;
    composition: number;
    quality: number;
    stability: number;
  };
  drivers?: Array<{
    factor?: string;
    category?: string;
    impact: "positive" | "negative";
    magnitude?: number;
    message: string;
  }>;
}

/**
 * Generates an empirical, deterministic fallback commentary from risk drivers
 * when Gemini API key is missing or the external service times out.
 */
export function generateDeterministicNarration(data: {
  total: number;
  band: string;
  subscores?: {
    concentration: number;
    liquidity: number;
    composition: number;
    quality: number;
    stability: number;
  };
  drivers?: Array<{
    impact: "positive" | "negative";
    message: string;
    category?: string;
  }>;
}): string {
  const { total, band, subscores, drivers = [] } = data;
  const primaryDriver = drivers[0]?.message;
  const secondaryDriver = drivers[1]?.message;

  let driverSummary = "";
  if (primaryDriver && secondaryDriver) {
    driverSummary = `${primaryDriver} ${secondaryDriver}`;
  } else if (primaryDriver) {
    driverSummary = primaryDriver;
  } else {
    driverSummary = "Asset allocation reflects current DEX liquidity depth and token program verification.";
  }

  let dimensionNote = "";
  if (subscores) {
    const sorted = Object.entries(subscores).sort((a, b) => a[1] - b[1]);
    const lowest = sorted[0];
    const highest = sorted[sorted.length - 1];
    if (lowest && highest && lowest[0] !== highest[0]) {
      dimensionNote = ` Primary vulnerability is ${lowest[0]} (${lowest[1]}/100), while ${highest[0]} remains strongest (${highest[1]}/100).`;
    }
  }

  return `Wallet scores ${total}/100 in Risk Band ${band}. ${driverSummary}${dimensionNote}`.trim();
}

export async function POST(request: Request) {
  let body: NarrateRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const {
    address = "Unknown",
    total = 50,
    band = "C",
    subscores = {
      concentration: 50,
      liquidity: 50,
      composition: 50,
      quality: 50,
      stability: 50,
    },
    drivers = [],
  } = body;

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // If no Gemini API key configured, gracefully degrade to deterministic narration
  if (!apiKey) {
    const fallback = generateDeterministicNarration({
      total,
      band,
      subscores,
      drivers,
    });

    return NextResponse.json({
      narration: fallback,
      model: "deterministic-fallback",
      generatedAt: new Date().toISOString(),
      fallback: true,
    });
  }

  // Gemini is configured: construct prompt strictly bounded by the factor table
  const prompt = `You are the risk narration engine for Soltrace. You receive a deterministic risk score and its factor breakdown for a Solana wallet. Your job is to summarize the risk profile in 2-3 sentences for an audience of DeFi-native traders. Be concise, objective, and specific about the numbers. Do not give financial advice. Do not mention tokens that aren't in the input.

Wallet Address: ${address}
Deterministic Score: ${total} / 100 (Risk Band: ${band})
Dimension Sub-scores (0-100 scale):
- Concentration (30% weight): ${subscores.concentration}
- Liquidity (25% weight): ${subscores.liquidity}
- Composition (20% weight): ${subscores.composition}
- Quality (15% weight): ${subscores.quality}
- Stability (10% weight): ${subscores.stability}

Top Factor Drivers:
${
  drivers.length > 0
    ? drivers
        .map(
          (d) =>
            `- [${d.impact.toUpperCase()}] (${d.category || "factor"}): ${d.message}`
        )
        .join("\n")
    : "No dominant single factor outliers detected."
}

Write exactly 2 to 3 sentences summarizing this risk profile.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: MODEL_NAME });

    // Enforce strict 3-second deadline for LLM response
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Gemini timeout")), TIMEOUT_MS)
    );

    const generatePromise = model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2, // Low temperature for factual consistency
        maxOutputTokens: 150,
      },
    });

    const result = await Promise.race([generatePromise, timeoutPromise]);
    const responseText = result.response.text()?.trim();

    if (!responseText) {
      throw new Error("Empty response from Gemini");
    }

    return NextResponse.json({
      narration: responseText,
      model: MODEL_NAME,
      generatedAt: new Date().toISOString(),
      fallback: false,
    });
  } catch (err: unknown) {
    console.warn("[api/narrate] Gemini call failed or timed out, using fallback:", err);

    const fallback = generateDeterministicNarration({
      total,
      band,
      subscores,
      drivers,
    });

    return NextResponse.json({
      narration: fallback,
      model: "deterministic-fallback",
      generatedAt: new Date().toISOString(),
      fallback: true,
    });
  }
}
