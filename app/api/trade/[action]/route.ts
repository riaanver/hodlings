import { cookies } from "next/headers";
import { randomBytes, createHash } from "node:crypto";
import { seal, unseal } from "@/lib/gmail-core";
import { accountSnapshot, abandonTrade, connectDevice, executeTrade, liveRequirements, prepareTrade, readIntent, refreshTrade, requireLive, TradeError, tradeStore, verifyDeviceProof, type DeviceUser } from "@/lib/gateway-trading";
import { getLiveQuote } from "@/lib/gateway-quotes";
import { parseTradeQuoteInput } from "@/lib/quotes";

const sessionName = "hodlings_trade_device";
const challengeName = "hodlings_trade_challenge";
const headers = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ action: string }> };
const key = () => process.env.TM_SESSION_KEY ?? "";
const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: process.env.TM_APP_ORIGIN?.startsWith("https:") ?? false, sameSite: "strict" as const, path: "/api/trade", maxAge });

async function requireUser() {
  const jar = await cookies();
  const user = unseal<DeviceUser>(jar.get(sessionName)?.value, key(), "trade-device-session");
  if (!user) throw new TradeError("Connect this device to its own Gateway wallet first.", 401);
  return user;
}

function errorResponse(error: unknown) {
  return Response.json({ error: error instanceof TradeError ? error.message : "Trading is temporarily unavailable. Check your order status before retrying." }, { status: error instanceof TradeError ? error.status : 503, headers });
}

function countryFor(request: Request) {
  // Vercel supplies this header at its edge. Local demos use an owner-configured country.
  return process.env.VERCEL === "1" ? request.headers.get("x-vercel-ip-country") : process.env.TM_LOCAL_COUNTRY ?? null;
}

export async function GET(request: Request, context: Context) {
  const { action } = await context.params;
  try {
    if (action === "status") {
      const requirements = liveRequirements();
      return Response.json({ enabled: requirements.length === 0, requirements }, { headers });
    }
    if (action === "challenge") {
      requireLive();
      const challenge = `hodlings-device-login:${randomBytes(32).toString("hex")}`;
      const jar = await cookies();
      jar.set(challengeName, seal({ challenge, expiresAt: Date.now() + 300000 }, key(), "trade-device-challenge"), cookieOptions(300));
      return Response.json({ challenge }, { headers });
    }
    const user = await requireUser();
    if (action === "account") {
      const snapshot = await accountSnapshot(user);
      const activeIntent = await tradeStore<string | null>("GET", `hodlings:active:${user.userId}`);
      return Response.json({ ...snapshot, activeIntent }, { headers });
    }
    if (action === "order") {
      const id = new URL(request.url).searchParams.get("id") ?? "";
      return Response.json(await refreshTrade(user, id), { headers });
    }
    return Response.json({ error: "Unknown trading action." }, { status: 404, headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    if (request.headers.get("origin") !== process.env.TM_APP_ORIGIN) throw new TradeError("Open the configured Hodlings app to use this action.", 403);
    const { action } = await context.params;
    if (!["disconnect", "abandon"].includes(action)) requireLive();
    const raw = await request.text();
    if (raw.length > 30000) throw new TradeError("Trading request is too large.");
    let body;
    try { body = JSON.parse(raw); } catch { throw new TradeError("Invalid trading request."); }
    if (!body || typeof body !== "object") throw new TradeError("Invalid trading request.");
    if (action === "connect") {
      const jar = await cookies();
      const state = unseal<{ challenge: string; expiresAt: number }>(jar.get(challengeName)?.value, key(), "trade-device-challenge");
      if (!state || typeof body.signature !== "string" || body.signature.length > 200 || !verifyDeviceProof(body.publicKey, state.challenge, body.signature)) throw new TradeError("Device verification failed. Reconnect and try again.", 401);
      const consumed = await tradeStore("SET", `hodlings:challenge:${createHash("sha256").update(state.challenge).digest("hex")}`, "1", "NX", "EX", 300);
      if (consumed !== "OK") throw new TradeError("This device challenge was already used. Reconnect.", 401);
      const account = await connectDevice(body.publicKey);
      const publicKey = { kty: "EC", crv: "P-256", x: body.publicKey.x, y: body.publicKey.y };
      jar.set(sessionName, seal({ ...account, publicKey, expiresAt: Date.now() + 3600000 }, key(), "trade-device-session"), cookieOptions(3600));
      jar.delete(challengeName);
      return Response.json({ connected: true }, { headers });
    }
    if (action === "disconnect") {
      (await cookies()).delete(sessionName);
      return Response.json({ connected: false }, { headers });
    }
    const user = await requireUser();
    if (action === "quote") return Response.json(await getLiveQuote(parseTradeQuoteInput(body), user.userId), { headers });
    if (action === "prepare") {
      if (body.confirm !== "REVIEW_REAL_TRADE") throw new TradeError("Review the real-money trade before preparing it.");
      return Response.json(await prepareTrade(user, body.id, body, countryFor(request)), { headers });
    }
    if (action === "execute") {
      if (body.confirm !== "EXECUTE_REAL_TRADE") throw new TradeError("Explicit real-money confirmation is required.");
      return Response.json(await executeTrade(user, body.id, body.signatures, countryFor(request)), { headers });
    }
    if (action === "abandon") return Response.json(await abandonTrade(user, body.id), { headers });
    if (action === "intent") return Response.json(await readIntent(user, body.id), { headers });
    return Response.json({ error: "Unknown trading action." }, { status: 404, headers });
  } catch (error) { return errorResponse(error); }
}
