"use client";

import { useEffect, useState } from "react";
import { deviceProof, signOrderPayloads } from "@/lib/device-signer";
import { displayDecimal, multiplyDecimal, type QuoteAsset } from "@/lib/quotes";
import type { Balance, TradeIntent, WalletAddress } from "@/lib/gateway-trading";

const button = "rounded-lg border border-rule px-4 py-3 text-sm disabled:opacity-50";

async function call(action: string, body?: object) {
  const response = await fetch(`/api/trade/${action}`, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "The trading request failed.");
  return result;
}

export default function RealTradePanel({ asset, amount }: { asset: QuoteAsset | undefined; amount: string }) {
  const [requirements, setRequirements] = useState<string[]>(["Checking live trading setup…"]);
  const [account, setAccount] = useState<{ wallets: WalletAddress[]; balances: Balance[]; activeIntent?: string } | null>(null);
  const [intent, setIntent] = useState<TradeIntent | null>(null);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [accepted, setAccepted] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pollingId = intent?.id;
  const pollingPhase = intent?.phase;

  useEffect(() => {
    let active = true;
    call("status").then(result => { if (active) setRequirements(result.requirements); }).catch(() => { if (active) setRequirements(["Live trading setup could not be checked."]); });
    return () => { active = false; };
  }, []);

  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); } catch (error) { setError(error instanceof Error ? error.message : "The trade could not be completed."); }
    finally { setBusy(false); }
  }

  async function refreshAccount() {
    const result = await call("account");
    setAccount(result);
    const lastIntent = result.activeIntent ?? sessionStorage.getItem("hodlings-live-intent");
    if (lastIntent) setIntent(await call(`order?id=${encodeURIComponent(lastIntent)}`));
  }

  useEffect(() => {
    if (!pollingId || !pollingPhase || !["submitting", "settling"].includes(pollingPhase)) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await call(`order?id=${encodeURIComponent(pollingId!)}`);
        if (!active) return;
        setIntent(result);
        if (result.phase === "closed") { setAccount(await call("account")); return; }
      } catch { if (active) setError("Settlement status could not be refreshed. Use Check order status before starting another trade."); }
      if (active && ++attempts < 20) timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    return () => { active = false; clearTimeout(timer); };
  }, [pollingId, pollingPhase]);

  const holding = account?.balances.find(row => row.asset_id === asset?.id && row.chain === asset?.chain && row.venue === "defi");
  const walletAddress = account?.wallets.find(row => row.chain_family === (asset?.chain === "solana" ? "solana" : "evm"));
  const activeOrder = intent && !["closed", "abandoned"].includes(intent.phase);
  const detail = intent?.detail;

  return <section className="space-y-5 rounded-2xl border border-rule bg-card p-5 sm:p-7" aria-labelledby="real-trade-title">
    <h2 id="real-trade-title" className="text-2xl font-semibold">Real-money trade access</h2>
    <p className="text-sm text-faded">This mode moves real funds. Each connected device has its own Gateway user and approves its own transactions. Live access is limited to supported USDC stock swaps on Solana and Base.</p>
    {requirements.length > 0 ? <div className="rounded-xl border border-rule bg-paper p-4"><p className="font-medium">Owner setup required</p><ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-faded">{requirements.map(item => <li key={item}>{item}</li>)}</ul><p className="mt-3 text-sm">You can complete the entire learning journey in practice mode.</p></div> : <>
      {!account && <>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /><span>I understand this browser stores the device signer. Clearing site data or losing this device can lose signing access. I will complete recovery planning before funding it.</span></label>
        <button type="button" disabled={!accepted || busy} className={`primary-action ${button}`} onClick={() => run(async () => { const { challenge } = await call("challenge"); await call("connect", await deviceProof(challenge)); await refreshAccount(); })}>Connect this device</button>
      </>}
      {account && <>
        <p className="text-sm text-sage-ink">Device wallet connected</p>
        <button type="button" disabled={busy} className={button} onClick={() => run(refreshAccount)}>Refresh wallet and orders</button>
        <button type="button" disabled={busy} className={`${button} ml-2`} onClick={() => run(async () => { await call("disconnect", {}); setAccount(null); setIntent(null); setConfirmed(false); })}>Disconnect device session</button>
        <dl className="space-y-2 text-sm">{account.balances.map((row, index) => <div key={index} className="flex justify-between gap-3"><dt>{row.symbol} · {row.chain ?? row.venue}</dt><dd>{displayDecimal(row.available)} available</dd></div>)}</dl>
        {asset && <div className="space-y-2 rounded-xl border border-rule bg-paper p-4 text-sm">
          <h3 className="font-medium">Funding the selected network</h3>
          <p>Selected listing {asset.symbol} on {asset.chain ?? asset.venue}. Fund with USDC on that exact network after checking your eligibility.</p>
          {walletAddress && <p className="break-all font-mono text-xs">{walletAddress.address}</p>}
          <p className="text-xs text-faded">A Solana address takes Solana transfers. An EVM address must receive funds on the selected EVM network. Sending on another network will not fund this trade.</p>
        </div>}
        {!activeOrder && <>
          <label className="block text-sm">Trade side<select className="ml-3 rounded border border-rule bg-paper p-2" value={side} onChange={event => { setSide(event.target.value as "buy" | "sell"); setConfirmed(false); }}><option value="buy">Buy using the example amount above</option><option value="sell">Sell the available holding of this listing</option></select></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>I want to review a real {side} of {asset?.symbol ?? "the selected listing"}{side === "buy" ? ` for ${amount} USDC before fees` : ` for ${holding?.available ?? "0"} tokens`}. I understand prices and fees may change.</span></label>
          <button type="button" disabled={busy || !confirmed || !asset || side === "sell" && !holding} className={button} onClick={() => run(async () => {
            const id = crypto.randomUUID();
            // Keep the intent ID before the network call so a timed-out prepare can be recovered.
            sessionStorage.setItem("hodlings-live-intent", id);
            setIntent(await call("prepare", { id, assetId: asset!.id, amount: side === "buy" ? amount : holding!.available, side, confirm: "REVIEW_REAL_TRADE" }));
            setConfirmed(false);
          })}>Prepare real trade for review</button>
        </>}
      </>}
      {intent && <div className="space-y-4 border-t border-rule pt-5">
        <h3 className="text-xl font-semibold">Trade review · {intent.quote.side ?? "buy"} {intent.quote.asset.symbol}</h3>
        <p className="break-all font-mono text-xs text-faded">Reference {intent.id} · {intent.phase} {detail ? `· ${detail.status}` : ""}</p>
        <p className="text-sm">Estimated {intent.quote.side === "sell" ? "net proceeds" : "total debit"} {displayDecimal(intent.quote.total)} {intent.quote.asset.currency}. Quoted fee {displayDecimal(intent.quote.fee)}. The actual fill may differ.</p>
        {intent.signingQuote && <div className="space-y-2 rounded-lg bg-blush p-4 text-sm"><p className="font-medium">Updated provider quote for signing</p><p>Input {displayDecimal(intent.signingQuote.qty)} {intent.quote.side === "sell" ? intent.quote.asset.symbol : "USDC"}</p><p>Expected output after fees {displayDecimal(intent.signingQuote.qty_out)} {intent.quote.side === "sell" ? "USDC" : intent.quote.asset.symbol}</p><p>Fee {displayDecimal(intent.signingQuote.fee)} {intent.signingQuote.fee_asset}</p><p className="text-xs text-faded">Review these updated terms before signing. They may differ from the earlier preview.</p></div>}
        {intent.phase === "prepared" && <>
          <p className="text-xs text-faded">The provider has returned {intent.payloads?.length ?? 0} transactions for device approval. This review expires shortly. Refreshing the status does not extend the quote.</p>
          <details className="text-xs text-faded"><summary>Inspect the exact signing payloads</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all">{intent.payloads?.map(row => row.payload).join("\n\n")}</pre></details>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>I approve signing and submitting this real-money trade.</span></label>
          <div className="flex flex-wrap gap-3"><button type="button" disabled={!confirmed || busy} className={`primary-action ${button}`} onClick={() => run(async () => { const signatures = await signOrderPayloads(intent.payloads ?? []); setIntent(await call("execute", { id: intent.id, signatures, confirm: "EXECUTE_REAL_TRADE" })); setConfirmed(false); await refreshAccount(); })}>Sign and submit real trade</button><button type="button" disabled={busy} className={button} onClick={() => run(async () => { setIntent(await call("abandon", { id: intent.id })); setConfirmed(false); })}>Discard unsigned trade</button></div>
        </>}
        <button type="button" disabled={busy} className={button} onClick={() => run(async () => { setIntent(await call(`order?id=${encodeURIComponent(intent.id)}`)); })}>Check order status</button>
        {detail && <section className="space-y-2 rounded-xl border border-rule p-4 text-sm" aria-label="Actual execution debrief">
          <h4 className="font-semibold">Provider execution debrief</h4>
          <p>Provider status {detail.status}. {detail.status !== "complete" ? "Settlement is not confirmed complete." : "The provider reports this order complete."}</p>
          <dl className="space-y-2">{[["Preview quantity", intent.quote.quantity], ["Filled quantity", detail.executed_qty], ["Preview price", intent.quote.price], ["Average fill price", detail.executed_vwap], ["Quoted fee", intent.quote.fee], ["Actual fee", detail.fee]].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-faded">{label}</dt><dd>{value ? displayDecimal(value) : "Not reported yet"}</dd></div>)}</dl>
          {detail.executed_qty && detail.executed_vwap && <p>Executed asset value before fees {displayDecimal(multiplyDecimal(detail.executed_qty, detail.executed_vwap))} {detail.quote_asset ?? intent.quote.asset.currency}. This is calculated from the provider’s filled quantity and average price.</p>}
          {detail.tx_hash && <p className="break-all font-mono text-xs">Transaction {detail.tx_hash}</p>}
          {detail.failure_reason && <p>{detail.failure_reason}</p>}
        </section>}
      </div>}
    </>}
    {error && <p role="alert" className="rounded-lg bg-blush p-3 text-sm">{error}</p>}
    {busy && <p role="status" className="text-sm text-faded">Checking with True Markets…</p>}
  </section>;
}
