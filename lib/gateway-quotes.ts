import { getGatewayToken } from "./gateway-auth";
import { addDecimal, subtractDecimal, validDecimal, type LiveQuote, type QuoteAsset } from "./quotes";

export class QuoteError extends Error {
  status: number;
  constructor(message: string, status = 503) { super(message); this.status = status; }
}

export async function getQuoteAssets(): Promise<QuoteAsset[]> {
  const response = await fetch("https://api.truemarkets.co/v1/gateway/assets?asset_class=stock&product_type=spot", {
    cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new QuoteError("The live asset catalog is unavailable. Try again shortly.");
  const body = await response.json();
  if (!Array.isArray(body.data)) throw new QuoteError("The live catalog returned an unexpected response.");
  return body.data.flatMap((row: Record<string, unknown>) => {
    const currency = row.venue === "defi" ? "USDC" : typeof row.cefi_instrument === "string" ? row.cefi_instrument.split("-")[1] : undefined;
    if (row.asset_class !== "stock" || row.type !== "spot" || row.is_active !== true || row.tradeable !== true || row.status !== "active" ||
      typeof row.id !== "string" || typeof row.symbol !== "string" || typeof row.name !== "string" ||
      (row.venue !== "cefi" && row.venue !== "defi") || !currency || !/^[A-Z0-9]{2,12}$/.test(currency)) return [];
    return [{ id: row.id, symbol: row.symbol, name: row.name, venue: row.venue, chain: typeof row.chain === "string" ? row.chain : null, currency, decimals: Number.isInteger(row.decimals) && Number(row.decimals) >= 0 && Number(row.decimals) <= 30 ? Number(row.decimals) : 8 }];
  }).sort((a: QuoteAsset, b: QuoteAsset) => a.symbol.localeCompare(b.symbol));
}

export async function getLiveQuote(input: { assetId: string; amount: string; side?: "buy" | "sell" }, userId = process.env.TM_USER_ID): Promise<LiveQuote> {
  if (!userId) throw new QuoteError("Live quotes are awaiting Gateway setup. You can use a simulated lesson below.");
  const side = input.side ?? "buy";
  const assets = await getQuoteAssets();
  const asset = assets.find(row => row.id === input.assetId);
  if (!asset) throw new QuoteError("This listing is unavailable for a buy preview. Choose another live listing.", 422);
  let accessToken: string;
  try { ({ accessToken } = await getGatewayToken()); }
  catch { throw new QuoteError("Live quotes are temporarily unavailable. You can use a simulated lesson below."); }
  const response = await fetch("https://api.truemarkets.co/v1/gateway/quotes", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", "TM-On-Behalf-Of": userId },
    body: JSON.stringify({ asset_id: asset.id, qty: input.amount, qty_unit: side === "buy" ? "quote" : "base", side }),
    cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    if (response.status === 429) throw new QuoteError("Too many quote requests. Wait a minute before trying again.", 429);
    if (response.status === 403) throw new QuoteError("True Markets could not provide this preview for the current account or location. Try a simulated lesson.", 403);
    if (response.status === 400 || response.status === 422) throw new QuoteError("A quote is unavailable for this listing or amount. Try another listing or use a simulated lesson.", 422);
    throw new QuoteError("True Markets could not provide a quote right now. Try again shortly.");
  }
  const quote = await response.json();
  if (![quote.qty, quote.price, quote.notional, quote.fee].every(validDecimal) || Number(quote.qty) <= 0 || Number(quote.price) <= 0 || Number(quote.notional) <= 0) {
    throw new QuoteError("True Markets returned an incomplete quote. Refresh before continuing.");
  }
  const now = Date.now();
  return {
    source: "live", asset, side, amount: input.amount, quantity: quote.qty, price: quote.price,
    notional: quote.notional, fee: quote.fee, total: side === "buy" ? addDecimal(quote.notional, quote.fee) : subtractDecimal(quote.notional, quote.fee),
    retrievedAt: new Date(now).toISOString(), reviewUntil: new Date(now + 60000).toISOString(),
  };
}
