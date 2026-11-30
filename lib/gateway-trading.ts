import { createHash, createPublicKey, verify, ECDH, type JsonWebKey } from "node:crypto";
import { getGatewayToken } from "./gateway-auth";
import { getLiveQuote } from "./gateway-quotes";
import { compareDecimal, multiplyDecimal, parseTradeQuoteInput, validDecimal, type LiveQuote } from "./quotes";

export class TradeError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
export type DeviceUser = { userId: string; publicKey: JsonWebKey; publicHex: string; expiresAt: number };
export type WalletAddress = { address: string; chain_family: string };
export type Balance = { asset_id?: string; symbol: string; chain: string | null; venue: string; available: string };
type Payload = { payload: string; digest: string };
export type OrderDetail = { order_id: string; status: string; asset_symbol?: string; side?: string; executed_qty?: string; executed_vwap?: string; fee?: string; quote_asset?: string; tx_hash?: string; failure_reason?: string };
type SigningQuote = { qty: string; qty_out: string; fee: string; fee_asset: string; base_asset: string; quote_asset: string; issues?: string[] };
export type TradeIntent = { id: string; userId: string; quote: LiveQuote; signingQuote?: SigningQuote; orderId?: string; payloads?: Payload[]; phase: "creating" | "prepared" | "submitting" | "settling" | "closed" | "abandoned"; expiresAt: number; detail?: OrderDetail };
export const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function liveRequirements(): string[] {
  const missing: string[] = [];
  if (process.env.TM_ENABLE_LIVE_TRADING !== "true") missing.push("Owner must enable live trading after the funding and recovery review.");
  if (!process.env.TM_KEY_FILE && !process.env.TM_ORG_KEY_JSON) missing.push("Gateway organization credentials are required.");
  if (!/^[a-f0-9]{64}$/i.test(process.env.TM_SESSION_KEY ?? "")) missing.push("A persistent server session encryption key is required.");
  if (!process.env.TM_REDIS_REST_URL || !process.env.TM_REDIS_REST_TOKEN) missing.push("Durable Redis storage is required to track orders and prevent repeat submissions.");
  if (!process.env.TM_APP_ORIGIN || !/^https:\/\//.test(process.env.TM_APP_ORIGIN) && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(process.env.TM_APP_ORIGIN)) missing.push("Configure the exact HTTPS app origin, or a local loopback origin.");
  if (process.env.TM_DEVICE_RECOVERY_REVIEWED !== "true") missing.push("Review device-key backup and recovery before enabling funded wallets.");
  return missing;
}

export function requireLive() {
  if (liveRequirements().length) throw new TradeError("Live trading is awaiting owner setup. Practice mode is available.", 503);
}

/** Commands remain server-side. Records and submission claims have no automatic expiry. */
export async function tradeStore<T>(...command: (string | number)[]): Promise<T> {
  const url = process.env.TM_REDIS_REST_URL ?? "";
  if (!url.startsWith("https://") || !process.env.TM_REDIS_REST_TOKEN) throw new TradeError("Order storage is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${process.env.TM_REDIS_REST_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(command), cache: "no-store", signal: AbortSignal.timeout(10000) });
  } catch { throw new TradeError("Order storage could not be reached. Check order status before retrying.", 503); }
  const data = await response.json();
  if (!response.ok || data.error) throw new TradeError("Order storage is unavailable. Check order status before retrying.", 503);
  return data.result as T;
}

export async function gatewayCall<T>(path: string, userId?: string, body?: object): Promise<T> {
  const { accessToken } = await getGatewayToken();
  let response: Response;
  try {
    response = await fetch(`https://api.truemarkets.co${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...(userId ? { "TM-On-Behalf-Of": userId } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch { throw new TradeError("The provider response is uncertain. Check order status before starting another trade.", 503); }
  if (!response.ok) {
    const messages: Record<number, string> = { 401: "Gateway authentication expired. Reconnect and retry.", 403: "The account or location is not permitted for this asset.", 409: "The provider is already processing this operation. Refresh its status.", 422: "The quote, available balance or order size is no longer valid. Refresh and review again.", 429: "Too many requests. Wait a minute and try again." };
    throw new TradeError(messages[response.status] ?? "The trading provider is temporarily unavailable.", response.status >= 500 ? 503 : response.status);
  }
  return response.json();
}

export function deviceIdentity(publicKey: JsonWebKey) {
  if (publicKey?.kty !== "EC" || publicKey.crv !== "P-256" || typeof publicKey.x !== "string" || typeof publicKey.y !== "string" || publicKey.d) throw new TradeError("Provide a public P-256 device key.");
  const key = createPublicKey({ key: publicKey, format: "jwk" });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(publicKey.x, "base64url"), Buffer.from(publicKey.y, "base64url")]);
  const publicHex = ECDH.convertKey(point, "prime256v1", undefined, "hex", "compressed") as string;
  return { key, publicHex, externalRef: `device_${createHash("sha256").update(publicHex).digest("hex").slice(0, 48)}` };
}

export function verifyDeviceProof(publicKey: JsonWebKey, challenge: string, signature: string) {
  try {
    return verify("sha256", Buffer.from(challenge), { key: deviceIdentity(publicKey).key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
  } catch { return false; }
}

export async function connectDevice(publicKey: JsonWebKey): Promise<{ userId: string; publicHex: string }> {
  const { publicHex, externalRef } = deviceIdentity(publicKey);
  const { accessToken } = await getGatewayToken();
  const claims = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const organizationId = claims.tm?.organization_id;
  if (!uuidPattern.test(organizationId ?? "")) throw new TradeError("Gateway organization identity is unavailable.", 503);
  const user = await gatewayCall<{ user_id: string; wallets: WalletAddress[] }>(`/v1/account/organizations/${organizationId}/users`, undefined, { external_ref_id: externalRef, signer_public_key: publicHex });
  if (!uuidPattern.test(user.user_id ?? "") || !Array.isArray(user.wallets) || !user.wallets.length) throw new TradeError("Wallets are provisioning. Reconnect with the same device in a moment.", 503);
  // The same external reference and device key recover the same account on reconnection.
  return { userId: user.user_id, publicHex };
}

export async function accountSnapshot(user: DeviceUser) {
  const { accessToken } = await getGatewayToken();
  const organizationId = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()).tm?.organization_id;
  if (!uuidPattern.test(organizationId ?? "")) throw new TradeError("Gateway organization identity is unavailable.", 503);
  const [account, result] = await Promise.all([
    gatewayCall<{ wallets: WalletAddress[] }>(`/v1/account/organizations/${organizationId}/users/${user.userId}`),
    gatewayCall<{ data: Balance[] }>("/v1/gateway/balances", user.userId),
  ]);
  if (!Array.isArray(account.wallets) || !Array.isArray(result.data)) throw new TradeError("The provider could not confirm the wallet balances.", 503);
  return { wallets: account.wallets, balances: result.data.filter(row => validDecimal(row.available)) };
}

export async function requireEligibleCountry(country: string | null) {
  if (!country || !/^[A-Z]{2}$/.test(country)) throw new TradeError("Country eligibility could not be verified. Live stock trading is unavailable.", 403);
  const restrictions = await gatewayCall<{ data: { venue?: string; product_type?: string; asset_class?: string; countries: { code: string }[] }[] }>("/v1/gateway/assets/restrictions");
  if (!Array.isArray(restrictions.data) || restrictions.data.some(rule => !Array.isArray(rule.countries))) throw new TradeError("Country restrictions could not be verified.", 503);
  if (restrictions.data.some(rule => (rule.venue === "defi" || rule.product_type === "spot" || rule.asset_class === "stock") && rule.countries.some(row => row.code === country))) throw new TradeError("Tokenized stock trading is unavailable in your country. The learning simulator remains available.", 403);
}

const recordKey = (userId: string, id: string) => `hodlings:intent:${userId}:${id}`;
const activeKey = (userId: string) => `hodlings:active:${userId}`;
async function saveIntent(intent: TradeIntent) {
  if (intent.phase === "prepared") {
    const saved = await tradeStore("EVAL", "if redis.call('exists',KEYS[2]) == 1 then return 0 end redis.call('set',KEYS[1],ARGV[1]) return 1", 2, recordKey(intent.userId, intent.id), `hodlings:submitted:${intent.userId}:${intent.id}`, JSON.stringify(intent));
    if (saved !== 1) throw new TradeError("This trade was already submitted or discarded.", 409);
  } else await tradeStore("SET", recordKey(intent.userId, intent.id), JSON.stringify(intent));
}
export async function readIntent(user: DeviceUser, id: string): Promise<TradeIntent> {
  if (!uuidPattern.test(id)) throw new TradeError("Invalid trade reference.");
  const raw = await tradeStore<string | null>("GET", recordKey(user.userId, id));
  if (!raw) throw new TradeError("This trade was not found for the connected device.", 404);
  const intent = JSON.parse(raw) as TradeIntent;
  if (intent.userId !== user.userId) throw new TradeError("This trade belongs to another user.", 403);
  return intent;
}
async function releaseIntent(intent: TradeIntent) {
  await tradeStore("EVAL", "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end", 1, activeKey(intent.userId), intent.id);
}

export async function prepareTrade(user: DeviceUser, id: string, input: unknown, country: string | null): Promise<TradeIntent> {
  if (!uuidPattern.test(id)) throw new TradeError("Invalid trade reference.");
  let params;
  try { params = parseTradeQuoteInput(input); } catch (error) { throw new TradeError(error instanceof Error ? error.message : "Invalid trade request."); }
  const previous = await tradeStore<string | null>("GET", recordKey(user.userId, id));
  if (previous) return readIntent(user, id);
  const currentActive = await tradeStore<string | null>("GET", activeKey(user.userId));
  if (currentActive) {
    if (currentActive === id) return readIntent(user, id);
    throw new TradeError("Review your existing trade before starting another one.", 409);
  }
  await requireEligibleCountry(country);
  const quote = await getLiveQuote(params, user.userId);
  // Restrict this first live release to signed, same-chain USDC spot swaps.
  if (quote.asset.venue !== "defi" || !["solana", "base"].includes(quote.asset.chain ?? "") || quote.asset.currency !== "USDC") throw new TradeError("Live mode currently supports USDC stock listings on Solana and Base.", 422);
  if (params.side === "buy" && compareDecimal(quote.notional, process.env.TM_MAX_TRADE_USDC ?? "5") > 0) throw new TradeError("This buy exceeds the owner’s live demonstration limit.", 422);
  const { balances } = await accountSnapshot(user);
  const balance = balances.find(row => row.venue === "defi" && row.chain === quote.asset.chain && (params.side === "buy" ? row.symbol === "USDC" : row.asset_id === quote.asset.id));
  if (!balance || compareDecimal(balance.available, params.side === "buy" ? quote.total : quote.quantity) < 0) throw new TradeError("The selected network’s available balance cannot cover this trade and its fee.", 422);
  const intent: TradeIntent = { id, userId: user.userId, quote, phase: "creating", expiresAt: Date.now() + 90000 };
  const reserved = await tradeStore("EVAL", "if redis.call('exists',KEYS[1]) == 1 then return 0 end redis.call('set',KEYS[1],ARGV[1]) redis.call('set',KEYS[2],ARGV[2]) return 1", 2, activeKey(user.userId), recordKey(user.userId, id), id, JSON.stringify(intent));
  if (reserved !== 1) throw new TradeError("Another trade is being prepared. Refresh order status.", 409);
  try {
    const order = await gatewayCall<{ order_id: string; status: string; payloads?: Payload[]; quote?: SigningQuote }>("/v1/gateway/orders", user.userId, { asset_id: quote.asset.id, qty: params.amount, qty_unit: params.side === "buy" ? "quote" : "base", side: params.side, type: "market", venue: "defi", chain: quote.asset.chain });
    if (!order.order_id) throw new TradeError("The wallet cannot fund the trade. Refresh its balance and quote.", 422);
    intent.orderId = order.order_id;
    if (order.status !== "initialized" || !Array.isArray(order.payloads) || !order.payloads.length) throw new TradeError("Unexpected order state. Refresh order status before continuing.", 409);
    if (order.payloads.length > 10 || order.payloads.some(row => typeof row.payload !== "string" || row.payload.length > 100000 || createHash("sha256").update(row.payload).digest("hex") !== row.digest)) throw new TradeError("The provider’s signing payload could not be verified.", 503);
    if (order.quote?.issues?.length) throw new TradeError("The provider reported an issue with this order. Refresh the preview before trying again.", 422);
    const signing = order.quote;
    if (!signing || ![signing.qty, signing.qty_out, signing.fee].every(validDecimal) || signing.quote_asset !== "USDC" || signing.fee_asset !== "USDC" || typeof signing.base_asset !== "string") throw new TradeError("The signing quote is incomplete or uses an unsupported fee currency. Refresh and review again.", 422);
    const minimumOutput = multiplyDecimal(params.side === "buy" ? quote.quantity : quote.total, "0.99");
    if (compareDecimal(signing.qty_out, minimumOutput) < 0) throw new TradeError("The prepared quote now returns over 1% less than the preview. Request a fresh quote before deciding.", 422);
    intent.signingQuote = signing;
    intent.payloads = order.payloads;
    intent.phase = "prepared";
    await saveIntent(intent);
    return intent;
  } catch (error) {
    // Forced DeFi orders cannot move funds without this device's signatures.
    intent.phase = "abandoned";
    await saveIntent(intent);
    await releaseIntent(intent);
    throw error;
  }
}

export function verifyOrderStamps(user: DeviceUser, payloads: Payload[], stamps: unknown): stamps is string[] {
  try {
    if (!Array.isArray(stamps) || stamps.length !== payloads.length) return false;
    return stamps.every((stamp, index) => {
      if (typeof stamp !== "string" || stamp.length > 2048) return false;
      const decoded = JSON.parse(Buffer.from(stamp, "base64url").toString());
      return decoded.publicKey === user.publicHex && decoded.scheme === "SIGNATURE_SCHEME_TK_API_P256" && typeof decoded.signature === "string" && /^[a-f0-9]+$/i.test(decoded.signature) && verify("sha256", Buffer.from(payloads[index].payload), deviceIdentity(user.publicKey).key, Buffer.from(decoded.signature, "hex"));
    });
  } catch { return false; }
}

export async function refreshTrade(user: DeviceUser, id: string): Promise<TradeIntent> {
  const intent = await readIntent(user, id);
  if (!intent.orderId) return intent;
  const detail = await gatewayCall<OrderDetail>(`/v1/gateway/orders/${encodeURIComponent(intent.orderId)}`, user.userId);
  if (detail.order_id !== intent.orderId) throw new TradeError("The order response did not match this trade.", 503);
  for (const field of ["executed_qty", "executed_vwap", "fee"] as const) if (detail[field] !== undefined && !validDecimal(detail[field])) delete detail[field];
  intent.detail = detail;
  if (["complete", "failed", "canceled"].includes(detail.status)) intent.phase = "closed";
  else if (detail.status !== "initialized") intent.phase = "settling";
  await saveIntent(intent);
  if (intent.phase === "closed") await releaseIntent(intent);
  return intent;
}

export async function executeTrade(user: DeviceUser, id: string, stamps: unknown, country: string | null) {
  const intent = await readIntent(user, id);
  if (intent.phase !== "prepared" || !intent.orderId || !intent.payloads) throw new TradeError("This trade is already submitted or is unavailable for signing. Refresh its status.", 409);
  if (intent.expiresAt <= Date.now()) throw new TradeError("This signing review expired. Discard it and request a fresh preview.", 422);
  await requireEligibleCountry(country);
  if (!verifyOrderStamps(user, intent.payloads, stamps)) throw new TradeError("The device signatures do not match this trade.", 403);
  // A durable, non-expiring claim prevents a second execute after retries or a timeout.
  const claimed = await tradeStore("SET", `hodlings:submitted:${user.userId}:${id}`, "execute", "NX");
  if (claimed !== "OK") return refreshTrade(user, id);
  intent.phase = "submitting";
  await saveIntent(intent);
  await gatewayCall(`/v1/gateway/orders/${encodeURIComponent(intent.orderId)}/execute`, user.userId, { signatures: stamps, auth_type: "api_key" });
  return refreshTrade(user, id);
}

export async function abandonTrade(user: DeviceUser, id: string) {
  const intent = await readIntent(user, id);
  if (intent.phase === "closed" || intent.phase === "abandoned") return intent;
  if (!["prepared", "creating"].includes(intent.phase)) throw new TradeError("This trade may be submitted. Refresh its status instead of discarding it.", 409);
  const claimed = await tradeStore("SET", `hodlings:submitted:${user.userId}:${id}`, "abandon", "NX");
  if (claimed !== "OK") throw new TradeError("This trade may be submitted. Refresh its status instead of discarding it.", 409);
  intent.phase = "abandoned";
  await saveIntent(intent);
  await releaseIntent(intent);
  return intent;
}
