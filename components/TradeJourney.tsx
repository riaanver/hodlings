"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { displayDecimal, quoteIsFresh, type QuoteAsset } from "@/lib/quotes";
import { exampleQuote, journeyKey, newPracticeWallet, readPracticeWallet, simulateFill, type FillScenario, type PracticeQuote, type PracticeWallet } from "@/lib/trade-practice";
import RealTradePanel from "./RealTradePanel";

const control = "w-full rounded-lg border border-rule bg-paper px-3 py-3 text-sm";
const button = "rounded-lg border border-rule px-4 py-3 text-sm disabled:opacity-50";

export default function TradeJourney() {
  const params = useSearchParams();
  const [wallet, setWallet] = useState<PracticeWallet>(newPracticeWallet);
  const walletRef = useRef(wallet);
  const storageAvailable = useRef(true);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"practice" | "real">("practice");
  const [assets, setAssets] = useState<QuoteAsset[]>([]);
  const [assetId, setAssetId] = useState("");
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState("20");
  const [source, setSource] = useState<"live" | "example">("live");
  const [quote, setQuote] = useState<PracticeQuote | null>(null);
  const [scenario, setScenario] = useState<FillScenario>("unchanged");
  const [reviewed, setReviewed] = useState(false);
  const [intentId, setIntentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [storageNote, setStorageNote] = useState("");
  const version = useRef(0);
  const initialId = params.get("assetId") ?? "";
  const initialSymbol = params.get("symbol") ?? "";

  useEffect(() => {
    const abort = new AbortController();
    queueMicrotask(() => {
      if (abort.signal.aborted) return;
      try { const restored = readPracticeWallet(localStorage.getItem(journeyKey)); setWallet(restored); walletRef.current = restored; }
      catch { storageAvailable.current = false; setStorageNote("This browser cannot save the practice wallet. It is available during this visit."); }
      setReady(true);
    });
    fetch("/api/quotes", { signal: abort.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (abort.signal.aborted) return;
      const supported = (result.assets as QuoteAsset[]).filter(asset => asset.currency === "USDC" && asset.venue === "defi");
      setAssets(supported);
      setAssetId(supported.find(asset => asset.id === initialId)?.id ?? supported.find(asset => asset.symbol === initialSymbol)?.id ?? "");
    }).catch(() => { if (!abort.signal.aborted) setError("Live listings are unavailable. You can explicitly choose Example prices to continue practicing."); });
    return () => { abort.abort(); };
  }, [initialId, initialSymbol]);

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const practicePosition = mode === "practice" ? wallet.position : null;
  const selected = practicePosition?.asset ?? assets.find(asset => asset.id === assetId);
  const visible = assets.filter(asset => `${asset.name} ${asset.symbol}`.toLowerCase().includes(search.toLowerCase())).slice(0, 60);
  const listings = selected && !visible.some(asset => asset.id === selected.id) ? [selected, ...visible] : visible;
  const side = wallet.position ? "sell" : "buy";
  const latest = wallet.receipts[0];
  const fresh = quote && quoteIsFresh({ ...quote, source: "live" }, now);

  function clearQuote() { version.current++; setQuote(null); setReviewed(false); setIntentId(""); setError(""); }

  async function updateWallet(update: (current: PracticeWallet) => PracticeWallet) {
    const commit = () => {
      let current = walletRef.current;
      try { if (storageAvailable.current) current = readPracticeWallet(localStorage.getItem(journeyKey)); } catch { storageAvailable.current = false; }
      const next = update(current);
      try { localStorage.setItem(journeyKey, JSON.stringify(next)); }
      catch { storageAvailable.current = false; setStorageNote("The latest practice activity is available for this visit, but could not be saved."); }
      walletRef.current = next; setWallet(next);
    };
    if (navigator.locks) await navigator.locks.request("hodlings-practice-wallet", commit);
    else commit();
  }

  async function getPreview(event: React.FormEvent) {
    event.preventDefault(); clearQuote(); setBusy(true);
    const requestVersion = version.current;
    try {
      const quantity = side === "sell" ? wallet.position!.quantity : amount;
      let result: PracticeQuote;
      if (source === "example") result = exampleQuote(side, quantity, selected);
      else {
        if (!selected) throw new Error("Choose a live listing first.");
        const response = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: selected.id, amount: quantity, side }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        result = data;
      }
      if (requestVersion === version.current) { setQuote(result); setIntentId(crypto.randomUUID()); setNow(Date.now()); }
    } catch (error) { if (requestVersion === version.current) setError(error instanceof Error ? error.message : "Could not obtain a preview."); }
    finally { setBusy(false); }
  }

  async function confirmPractice() {
    if (!quote || !reviewed || !fresh) return;
    setBusy(true);
    try { await updateWallet(current => simulateFill(current, quote, scenario, intentId)); clearQuote(); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not record the practice trade."); }
    finally { setBusy(false); }
  }

  function downloadJournal() {
    const blob = new Blob([JSON.stringify({ mode: "simulated", exportedAt: new Date().toISOString(), ...wallet }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "hodlings-learning-journal.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <main className="page-wash min-h-dvh px-5 py-10"><div className="mx-auto max-w-3xl space-y-6">
    <nav className="flex flex-wrap gap-5 text-sm"><Link href="/" className="underline underline-offset-4">← Discovery</Link><Link href="/practice" className="underline underline-offset-4">Your lessons</Link></nav>
    <header className="space-y-3"><p className="font-mono text-xs uppercase tracking-widest text-signal">Discover · Prepare · Review · Confirm · Reflect</p><h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Your first trade, step by step</h1><p className="text-faded">Walk through buying, holding and selling. Learn what changes between a preview and a fill, and make room for the decision to wait.</p></header>
    <div className="flex gap-3" aria-label="Trade mode">{(["practice", "real"] as const).map(item => <button key={item} type="button" aria-pressed={mode === item} className={`${button} ${mode === item ? "border-signal bg-blush text-signal" : ""}`} onClick={() => { clearQuote(); setMode(item); }}>{item === "practice" ? "Practice · virtual money" : "Real-money access"}</button>)}</div>
    {mode === "practice" && <section className="space-y-3 rounded-2xl border border-rule bg-card p-5"><h2 className="text-xl font-semibold">1. Prepare your practice wallet</h2><p className="text-sm text-faded">You start with 100 virtual USDC. These balances and fills are simulated, including when the exercise uses a live Gateway quote.</p><p className="font-mono text-xl text-signal">{displayDecimal(wallet.cash)} virtual USDC available</p>{wallet.position && <p className="text-sm">Holding {displayDecimal(wallet.position.quantity, 8)} {wallet.position.asset.symbol} in this practice wallet.</p>}<p role="status" className="text-xs text-faded">{storageNote || "Your practice wallet and journal stay on this device."}</p></section>}
    <section className="discovery-panel space-y-4 rounded-2xl border border-rule p-5 sm:p-7" aria-labelledby="journey-review">
      <h2 id="journey-review" className="text-2xl font-semibold">{mode === "practice" ? `2. Review a ${side} preview` : "Choose a listing for live access"}</h2>
      {mode === "practice" && <div className="flex flex-wrap gap-2">{(["live", "example"] as const).map(item => <button key={item} type="button" aria-pressed={source === item} disabled={busy} className={`${button} ${source === item ? "border-signal" : ""}`} onClick={() => { clearQuote(); setSource(item); }}>{item === "live" ? "Live Gateway prices" : "Example prices"}</button>)}</div>}
      <form onSubmit={getPreview} className="space-y-4">
        <label className="block space-y-2 text-sm"><span>Find a company</span><input type="search" className={control} value={search} placeholder="e.g. Apple" disabled={busy || !!practicePosition} onChange={event => setSearch(event.target.value)} /></label>
        <label className="block space-y-2 text-sm"><span>Selected token listing</span><select className={control} value={selected?.id ?? assetId} disabled={busy || !!practicePosition} onChange={event => { clearQuote(); setAssetId(event.target.value); }}><option value="">{source === "example" && mode === "practice" ? "Use the fictional LEARN token" : "Choose a listing"}</option>{listings.map(asset => <option key={asset.id} value={asset.id}>{asset.symbol} · {asset.name} · {asset.chain ?? asset.venue}</option>)}</select></label>
        {!practicePosition && <label className="block space-y-2 text-sm"><span>Asset cost before fees (USDC)</span><input className={control} type="number" min="1" max="1000" step="0.01" required value={amount} disabled={busy} onChange={event => { clearQuote(); setAmount(event.target.value); }} /></label>}
        {mode === "practice" && <button type="submit" disabled={!ready || busy || source === "live" && !selected} className={`primary-action ${button}`}>{busy ? "Loading preview…" : wallet.position ? "Preview selling the practice holding" : "Preview a practice buy"}</button>}
      </form>
      {mode === "practice" && quote && <div className="space-y-4 border-t border-rule pt-4">
        <p className="font-mono text-xs uppercase text-signal">{quote.source === "live" ? "Live Gateway preview" : "Fictional example prices"} · Practice execution</p>
        <dl className="space-y-2 text-sm">{[["Token quantity", `${displayDecimal(quote.quantity, 8)} ${quote.asset.symbol}`], ["Asset value before fees", `${displayDecimal(quote.notional)} USDC`], ["Quoted fee", `${displayDecimal(quote.fee)} USDC`], [side === "buy" ? "Estimated total debit" : "Estimated net proceeds", `${displayDecimal(quote.total)} USDC`]].map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-faded">{label}</dt><dd className="text-right font-mono">{value}</dd></div>)}</dl>
        <p className="text-xs text-faded">The fee is {side === "buy" ? "added to the cost" : "deducted from the proceeds"}. Display amounts are rounded. Live previews are estimates and can change.</p>
        <label className="block space-y-2 text-sm"><span>Choose a teaching scenario</span><select className={control} value={scenario} onChange={event => { setScenario(event.target.value as FillScenario); setReviewed(false); }}><option value="unchanged">Fill matches the preview</option><option value="less-output">Receive 1% less output than previewed</option></select></label>
        <p className="text-xs text-faded">The 1% change is a hypothetical lesson, independent of True Markets execution. A real fill may differ in either direction.</p>
        <label className="flex gap-3 text-sm"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /><span>I reviewed the asset, amount and fee, and understand this is a simulated {side}.</span></label>
        {!fresh && <p role="status" className="text-sm text-signal">Refresh the preview before confirming.</p>}
        <button type="button" disabled={busy || !fresh || !reviewed} className={`primary-action ${button}`} onClick={confirmPractice}>Confirm simulated {side}</button>
      </div>}
      {mode === "practice" && <button type="button" disabled={!ready || busy} className="text-sm text-signal underline underline-offset-4" onClick={async () => { clearQuote(); await updateWallet(current => ({ ...current, waited: true })); }}>I choose to wait and keep learning</button>}
      {error && <p role="alert" className="rounded-lg bg-blush p-3 text-sm">{error}</p>}
    </section>
    {mode === "real" && <RealTradePanel asset={selected} amount={amount} />}
    {mode === "practice" && <>
      {latest && <section className="space-y-4 rounded-2xl border border-rule bg-card p-5 sm:p-7" aria-labelledby="execution-debrief"><h2 id="execution-debrief" className="text-2xl font-semibold">3. Review your simulated fill</h2><p className="text-xs text-signal">SIMULATED RECEIPT · {latest.side.toUpperCase()} · {latest.source === "live" ? "Based on a live preview" : "Based on example prices"}</p>
        <dl className="space-y-3 text-sm">{[["Preview quantity", `${displayDecimal(latest.previewQuantity, 8)} ${latest.symbol}`], ["Simulated filled quantity", `${displayDecimal(latest.filledQuantity, 8)} ${latest.symbol}`], [latest.side === "buy" ? "Preview total debit" : "Preview net proceeds", `${displayDecimal(latest.previewTotal)} USDC`], [latest.side === "buy" ? "Simulated total debit" : "Simulated net proceeds", `${displayDecimal(latest.total)} USDC`], ["Fee in this exercise", `${displayDecimal(latest.fee)} USDC`]].map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-faded">{label}</dt><dd className="text-right">{value}</dd></div>)}</dl>
        <p className="rounded-lg bg-blush p-4 text-sm">{latest.scenario === "unchanged" ? "This simulated fill matched its preview. In a real trade, verify the final receipt before assuming the estimate was exact." : latest.side === "buy" ? "In this teaching scenario you spent the same total but received 1% fewer tokens. The effective price was higher than previewed." : "In this teaching scenario you sold the same quantity and received 1% less USDC after fees. Compare net proceeds as well as price."}</p>
        <p className="text-sm">{latest.side === "sell" ? "Your simulated proceeds are now USDC in the practice wallet. A bank withdrawal would be a separate cash-out step." : "You now hold a simulated position. Preview its sale above to complete the exit step."}</p>
      </section>}
      <section className="space-y-3 rounded-2xl border border-rule bg-card p-5"><h2 className="text-xl font-semibold">Your learning journal</h2><ul className="space-y-2 text-sm"><li>{wallet.waited ? "✓" : "○"} Practiced making a deliberate decision to wait</li><li>{wallet.receipts.some(row => row.side === "buy") ? "✓" : "○"} Reviewed a simulated buy receipt</li><li>{wallet.receipts.some(row => row.side === "sell") ? "✓" : "○"} Followed simulated sale proceeds back to the wallet</li></ul><p className="text-xs text-faded">Milestones recognize understanding and reflection. They carry no financial reward.</p>
        {wallet.receipts.length > 0 && <details><summary className="cursor-pointer text-sm">Recent practice receipts ({wallet.receipts.length})</summary><ul className="mt-3 space-y-2 text-sm">{wallet.receipts.map(row => <li key={row.id}>{row.side} {row.symbol} · {displayDecimal(row.total)} virtual USDC · {new Date(row.at).toLocaleString()}</li>)}</ul></details>}
        <div className="flex flex-wrap gap-3"><button type="button" disabled={!ready} className={button} onClick={downloadJournal}>Download practice journal</button><button type="button" disabled={!ready || busy} className={button} onClick={async () => { clearQuote(); await updateWallet(newPracticeWallet); }}>Reset virtual wallet</button><Link href="/practice" className={`${button} inline-block`}>Continue lessons</Link></div>
      </section>
    </>}
  </div></main>;
}
