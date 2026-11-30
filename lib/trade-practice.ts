import { addDecimal, compareDecimal, floorDecimal, multiplyDecimal, subtractDecimal, validDecimal, type LiveQuote, type QuoteAsset } from "./quotes";

export const journeyKey = "hodlings-trade-journey-v1";
export type PracticeQuote = Omit<LiveQuote, "source"> & { source: "live" | "example" };
export type FillScenario = "unchanged" | "less-output";
export type PracticeReceipt = {
  id: string; side: "buy" | "sell"; symbol: string; currency: string;
  previewQuantity: string; filledQuantity: string; previewTotal: string; total: string;
  fee: string; scenario: FillScenario; at: string; source: "live" | "example";
};
export type PracticeWallet = { cash: string; currency: string; position: { asset: QuoteAsset; quantity: string; cost: string } | null; receipts: PracticeReceipt[]; waited: boolean };
export const newPracticeWallet = (): PracticeWallet => ({ cash: "100", currency: "USDC", position: null, receipts: [], waited: false });

export function exampleQuote(side: "buy" | "sell", amount: string, asset?: QuoteAsset): PracticeQuote {
  if (!validDecimal(amount) || compareDecimal(amount, "0") <= 0) throw new Error("Enter a positive example amount.");
  const listing = asset ?? { id: "example", symbol: "LEARN", name: "Learning token", venue: "defi", chain: "practice", currency: "USDC" };
  const quantity = side === "buy" ? multiplyDecimal(amount, "0.1") : amount;
  const notional = side === "buy" ? amount : multiplyDecimal(quantity, "10");
  const fee = multiplyDecimal(notional, "0.002");
  const now = Date.now();
  return { source: "example", side, asset: listing, amount, quantity, price: "10", notional, fee, total: side === "buy" ? addDecimal(notional, fee) : subtractDecimal(notional, fee), retrievedAt: new Date(now).toISOString(), reviewUntil: new Date(now + 60000).toISOString() };
}

export function simulateFill(wallet: PracticeWallet, quote: PracticeQuote, scenario: FillScenario, id: string, now = Date.now()): PracticeWallet {
  if (!id || wallet.receipts.some(receipt => receipt.id === id)) return wallet;
  if (Date.parse(quote.reviewUntil) <= now || !Number.isFinite(Date.parse(quote.reviewUntil))) throw new Error("Refresh the quote before confirming the practice trade.");
  if (wallet.currency !== quote.asset.currency) throw new Error("This practice wallet uses USDC. Choose a USDC listing.");
  const side = quote.side ?? "buy";
  if (side === "buy" && wallet.position) throw new Error("Review or sell your existing practice position first.");
  if (side === "buy" && compareDecimal(wallet.cash, quote.total) < 0) throw new Error("The practice wallet cannot cover the asset cost plus fees. Try a smaller amount.");
  if (side === "sell" && (!wallet.position || wallet.position.asset.id !== quote.asset.id || compareDecimal(wallet.position.quantity, quote.quantity) !== 0)) throw new Error("Preview selling the full practice holding before confirming.");
  // Explicit teaching scenario, unrelated to provider execution or a prediction.
  const filledQuantity = side === "buy" && scenario === "less-output" ? floorDecimal(multiplyDecimal(quote.quantity, "0.99"), quote.asset.decimals ?? 8) : quote.quantity;
  if (compareDecimal(filledQuantity, "0") <= 0) throw new Error("This example rounds below the token’s smallest unit. Try a larger practice amount.");
  const total = side === "sell" && scenario === "less-output" ? multiplyDecimal(quote.total, "0.99") : quote.total;
  const receipt: PracticeReceipt = { id, side, symbol: quote.asset.symbol, currency: quote.asset.currency, previewQuantity: quote.quantity, filledQuantity, previewTotal: quote.total, total, fee: quote.fee, scenario, at: new Date(now).toISOString(), source: quote.source };
  let position = wallet.position;
  if (side === "buy") position = { asset: quote.asset, quantity: filledQuantity, cost: total };
  else if (position) {
    const remaining = subtractDecimal(position.quantity, quote.quantity);
    position = compareDecimal(remaining, "0") === 0 ? null : { ...position, quantity: remaining };
  }
  return { ...wallet, position, cash: side === "buy" ? subtractDecimal(wallet.cash, total) : addDecimal(wallet.cash, total), receipts: [receipt, ...wallet.receipts].slice(0, 20) };
}

export function readPracticeWallet(raw: string | null): PracticeWallet {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || value.currency !== "USDC" || !validDecimal(value.cash) || compareDecimal(value.cash, "100000") > 0 || !Array.isArray(value.receipts) || value.receipts.length > 20 || typeof value.waited !== "boolean") return newPracticeWallet();
    if (value.position && (!validDecimal(value.position.quantity) || !validDecimal(value.position.cost) || typeof value.position.asset?.id !== "string" || typeof value.position.asset.symbol !== "string" || value.position.asset.currency !== "USDC")) return newPracticeWallet();
    if (value.receipts.some((row: PracticeReceipt) => !row || typeof row.id !== "string" || !["buy", "sell"].includes(row.side) || typeof row.symbol !== "string" || row.currency !== "USDC" || ![row.previewQuantity, row.filledQuantity, row.previewTotal, row.total, row.fee].every(validDecimal) || !["unchanged", "less-output"].includes(row.scenario) || !["live", "example"].includes(row.source) || !Number.isFinite(Date.parse(row.at)))) return newPracticeWallet();
    return { ...value, position: value.position ? { ...value.position, quantity: floorDecimal(value.position.quantity, value.position.asset.decimals ?? 8) } : null };
  } catch { return newPracticeWallet(); }
}
