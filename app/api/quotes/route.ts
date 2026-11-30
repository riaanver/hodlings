import { getLiveQuote, getQuoteAssets, QuoteError } from "@/lib/gateway-quotes";
import { parseTradeQuoteInput } from "@/lib/quotes";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  try { return Response.json({ assets: await getQuoteAssets(), source: "live" }, { headers }); }
  catch { return Response.json({ error: "The live catalog is unavailable. You can still use a simulated lesson." }, { status: 503, headers }); }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: "Open the practice page to request a quote." }, { status: 403, headers });
  let input;
  try {
    const body = await request.text();
    if (body.length > 1024) throw new Error("Quote request is too large.");
    input = parseTradeQuoteInput(JSON.parse(body));
  } catch (error) {
    return Response.json({ error: error instanceof SyntaxError ? "Send a valid quote request." : error instanceof Error ? error.message : "Invalid quote request." }, { status: 400, headers });
  }
  try { return Response.json(await getLiveQuote(input), { headers }); }
  catch (error) {
    return Response.json({ error: error instanceof QuoteError ? error.message : "The live quote service is unavailable. Try again shortly." }, { status: error instanceof QuoteError ? error.status : 503, headers });
  }
}
