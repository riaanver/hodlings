export type QuoteAsset = { id: string; symbol: string; name: string; venue: string; chain: string | null; currency: string; decimals?: number };
export type LiveQuote = {
  source: "live";
  asset: QuoteAsset;
  amount: string;
  quantity: string;
  price: string;
  notional: string;
  fee: string;
  total: string;
  retrievedAt: string;
  reviewUntil: string;
  side?: "buy" | "sell";
};

const decimal = /^\d{1,18}(?:\.\d{1,30})?$/;

export function validDecimal(value: unknown): value is string {
  return typeof value === "string" && decimal.test(value);
}

/** Preserve provider precision when combining decimal strings. */
export function addDecimal(left: string, right: string): string {
  if (!validDecimal(left) || !validDecimal(right)) throw new Error("Invalid decimal amount");
  const places = Math.max(left.split(".")[1]?.length ?? 0, right.split(".")[1]?.length ?? 0);
  const units = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  };
  const sum = (units(left) + units(right)).toString().padStart(places + 1, "0");
  if (!places) return sum;
  return `${sum.slice(0, -places)}.${sum.slice(-places)}`.replace(/\.?0+$/, "");
}

export function compareDecimal(left: string, right: string): number {
  if (!validDecimal(left) || !validDecimal(right)) throw new Error("Invalid decimal amount");
  const places = Math.max(left.split(".")[1]?.length ?? 0, right.split(".")[1]?.length ?? 0);
  const units = (value: string) => BigInt(value.split(".")[0] + (value.split(".")[1] ?? "").padEnd(places, "0"));
  return units(left) > units(right) ? 1 : units(left) < units(right) ? -1 : 0;
}

export function subtractDecimal(left: string, right: string): string {
  if (compareDecimal(left, right) < 0) throw new Error("Amount cannot be negative");
  const places = Math.max(left.split(".")[1]?.length ?? 0, right.split(".")[1]?.length ?? 0);
  const units = (value: string) => BigInt(value.split(".")[0] + (value.split(".")[1] ?? "").padEnd(places, "0"));
  const difference = (units(left) - units(right)).toString().padStart(places + 1, "0");
  return places ? `${difference.slice(0, -places)}.${difference.slice(-places)}`.replace(/\.?0+$/, "") : difference;
}

export function multiplyDecimal(left: string, right: string): string {
  if (!validDecimal(left) || !validDecimal(right)) throw new Error("Invalid decimal amount");
  const places = (left.split(".")[1]?.length ?? 0) + (right.split(".")[1]?.length ?? 0);
  const product = (BigInt(left.replace(".", "")) * BigInt(right.replace(".", ""))).toString().padStart(places + 1, "0");
  const result = places ? `${product.slice(0, -places)}.${product.slice(-places)}`.replace(/\.?0+$/, "") : product;
  // Quote accounting uses at most 30 fractional places, always rounding down.
  return result.includes(".") ? result.split(".")[0] + "." + result.split(".")[1].slice(0, 30) : result;
}

export function floorDecimal(value: string, places: number): string {
  if (!validDecimal(value) || !Number.isInteger(places) || places < 0 || places > 30) throw new Error("Invalid decimal precision");
  const [whole, fraction] = value.split(".");
  if (!fraction || places === 0) return whole;
  return `${whole}.${fraction.slice(0, places)}`.replace(/\.?0+$/, "");
}

export function parseTradeQuoteInput(value: unknown): { assetId: string; amount: string; side: "buy" | "sell" } {
  const input = value as Record<string, unknown> | null;
  if (input?.side !== undefined && input.side !== "buy" && input.side !== "sell") throw new Error("Choose a buy or sell preview.");
  if (input?.side !== "sell") return { ...parseQuoteInput(value), side: "buy" };
  parseQuoteInput({ assetId: input.assetId, amount: "1" });
  if (!validDecimal(input.amount) || compareDecimal(input.amount, "0") <= 0 || compareDecimal(input.amount, "1000000") > 0) throw new Error("Enter a positive token quantity to sell.");
  return { assetId: input.assetId as string, amount: input.amount, side: "sell" };
}

export function parseQuoteInput(value: unknown): { assetId: string; amount: string } {
  if (!value || typeof value !== "object") throw new Error("Choose an asset and enter an amount.");
  const input = value as Record<string, unknown>;
  if (typeof input.assetId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.assetId)) {
    throw new Error("Choose an asset from the live catalog.");
  }
  if (typeof input.amount !== "string" || !/^\d{1,4}(?:\.\d{1,2})?$/.test(input.amount) || Number(input.amount) < 1 || Number(input.amount) > 1000) {
    throw new Error("Enter a practice amount from 1 to 1,000, with up to two decimal places.");
  }
  return { assetId: input.assetId, amount: input.amount };
}

export function quoteIsFresh(quote: LiveQuote, now = Date.now()): boolean {
  return Number.isFinite(Date.parse(quote.reviewUntil)) && now < Date.parse(quote.reviewUntil);
}

/** Display rounding only. Calculations and the practice receipt retain the original strings. */
export function displayDecimal(value: string, places = 6): string {
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length <= places) return value;
  const scale = BigInt(10) ** BigInt(places);
  const rounded = BigInt(whole) * scale + BigInt(fraction.slice(0, places)) + BigInt(Number(fraction[places]) >= 5 ? 1 : 0);
  if (rounded === BigInt(0) && Number(value) > 0) return `<${1 / 10 ** places}`;
  return `${rounded / scale}.${(rounded % scale).toString().padStart(places, "0")}`.replace(/\.?0+$/, "");
}

export function quoteQuiz(quote: LiveQuote) {
  // Concept choices remain distinct when the quoted fee happens to be zero.
  return {
    question: "What makes up the estimated amount leaving the wallet on this buy?",
    choices: ["The token quantity multiplied by the fee", "The asset cost plus the quoted fee", "Only the quoted fee"],
    answer: 1,
    feedback: `The fee is added to the asset cost. The estimated total is approximately ${displayDecimal(quote.total)} ${quote.asset.currency}.`,
  };
}

export function nextSkill(progress: readonly string[]) {
  const order = ["ownership", "fees", "exit"] as const;
  return order.find(skill => !progress.includes(skill)) ?? "fees";
}
