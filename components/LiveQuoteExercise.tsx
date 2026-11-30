"use client";

import { useEffect, useRef, useState } from "react";
import { displayDecimal, quoteIsFresh, quoteQuiz, type LiveQuote, type QuoteAsset } from "@/lib/quotes";

const control = "w-full rounded-lg border border-rule bg-paper px-3 py-3 text-sm";

export default function LiveQuoteExercise({ initialAssetId, initialSymbol, onMastered, onMistake }: {
  initialAssetId: string; initialSymbol: string | null; onMastered: () => void; onMistake?: () => void;
}) {
  const [assets, setAssets] = useState<QuoteAsset[]>([]);
  const [assetId, setAssetId] = useState("");
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState("20");
  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [receipt, setReceipt] = useState<LiveQuote | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/quotes", { signal: abort.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setAssets(result.assets);
        // Preserve the exact listing chosen in discovery. Old links may only have a symbol.
        const selected = result.assets.find((asset: QuoteAsset) => asset.id === initialAssetId)
          ?? result.assets.find((asset: QuoteAsset) => asset.symbol === initialSymbol);
        setAssetId(selected?.id ?? "");
        if (initialAssetId && !selected) setError("That listing is currently unavailable. Choose another live listing.");
      } catch (error) {
        if (!abort.signal.aborted) setError(error instanceof Error ? error.message : "The live catalog is unavailable.");
      } finally { if (!abort.signal.aborted) setLoadingAssets(false); }
    }
    void load();
    return () => { abort.abort(); controller.current?.abort(); };
  }, [initialAssetId, initialSymbol]);

  useEffect(() => {
    if (!quote) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote]);

  function invalidate() {
    requestId.current++;
    controller.current?.abort();
    setBusy(false); setQuote(null); setReceipt(null); setAnswer(null); setError("");
  }

  async function requestQuote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    invalidate();
    const id = ++requestId.current;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    try {
      const response = await fetch("/api/quotes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, amount }), signal: abort.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (id === requestId.current) { setQuote(result); setNow(Date.now()); }
    } catch (error) {
      if (id === requestId.current && !abort.signal.aborted) setError(error instanceof Error ? error.message : "Could not load a live quote.");
    } finally { if (id === requestId.current) setBusy(false); }
  }

  const selected = assets.find(asset => asset.id === assetId);
  const matching = assets.filter(asset => `${asset.symbol} ${asset.name}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 80);
  const visibleAssets = selected && !matching.some(asset => asset.id === selected.id) ? [selected, ...matching] : matching;
  const fresh = quote && quoteIsFresh(quote, now);
  const quiz = quote ? quoteQuiz(quote) : null;
  const correct = quiz && answer === quiz.answer;

  return <div className="space-y-5">
    <div className="rounded-xl border border-signal/30 bg-blush p-4 text-sm">
      <p className="font-medium text-signal">Learn with a live price preview</p>
      <p className="mt-1 text-faded">Choose a tokenized stock and an example amount. Read the quote, check your understanding, then record a practice buy.</p>
    </div>
    <form onSubmit={requestQuote} className="space-y-4">
      <label className="block space-y-2 text-sm"><span>Find a company or symbol</span><input type="search" className={control} value={search} placeholder="e.g. Apple" disabled={!!receipt || busy} onChange={event => setSearch(event.target.value)} /></label>
      <label className="block space-y-2 text-sm"><span>Tokenized stock listing</span>
        <select className={control} value={assetId} disabled={loadingAssets || busy || !!receipt} onChange={event => { invalidate(); setAssetId(event.target.value); }} required>
          <option value="">{loadingAssets ? "Loading live listings…" : "Choose a listing"}</option>
          {visibleAssets.map(asset => <option key={asset.id} value={asset.id}>{asset.symbol} · {asset.name} · {asset.venue === "cefi" ? "Exchange" : asset.chain} · {asset.currency}</option>)}
        </select>
      </label>
      <label className="block space-y-2 text-sm"><span>Example asset cost {selected ? `(${selected.currency}, before fees)` : "(before fees)"}</span>
        <input className={control} inputMode="decimal" type="number" min="1" max="1000" step="0.01" value={amount} disabled={busy || !!receipt} onChange={event => { invalidate(); setAmount(event.target.value); }} required />
      </label>
      <p className="text-xs text-faded">The fee is added to the asset cost. {selected?.currency === "USDC" ? "USDC is a token designed to track the US dollar. " : ""}A preview doesn’t establish eligibility to trade.</p>
      {!receipt && <button type="submit" disabled={!assetId || busy} className="primary-action rounded-lg px-4 py-3 text-sm disabled:opacity-50">{busy ? "Fetching live quote…" : quote ? "Refresh live quote" : "Get live quote"}</button>}
    </form>
    {error && <p role="alert" className="rounded-lg border border-rule bg-blush p-3 text-sm">{error}</p>}
    {quote && <section className="space-y-4" aria-label="Live quote preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs uppercase text-signal">Live · True Markets Gateway</p>
        <p className="text-xs text-faded">Fetched {new Date(quote.retrievedAt).toLocaleTimeString()}</p>
      </div>
      <dl className="divide-y divide-rule border-y border-rule text-sm">
        {[["Estimated token quantity", quote.quantity, quote.asset.symbol], ["Price per token", quote.price, quote.asset.currency], ["Asset cost", quote.notional, quote.asset.currency], ["Quoted fee", quote.fee, quote.asset.currency], ["Estimated total debit", quote.total, quote.asset.currency]].map(([label, value, unit]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-faded">{label}</dt><dd title={`${value} ${unit}`} className="max-w-full break-all text-right font-mono text-xs sm:text-sm">{displayDecimal(value, label === "Estimated token quantity" ? 8 : 6)} {unit}</dd></div>)}
      </dl>
      <p className="text-xs text-faded">Amounts are rounded for display. This is a non-binding estimate. Final execution may differ. We ask you to refresh after 60 seconds before recording a practice fill.</p>
      <details className="text-xs text-faded"><summary className="cursor-pointer">Exact quote values</summary><dl className="mt-2 space-y-1 break-all">{[["Quantity", quote.quantity], ["Price", quote.price], ["Asset cost", quote.notional], ["Fee", quote.fee], ["Total debit", quote.total]].map(([label, value]) => <div key={label}><dt className="inline">{label} </dt><dd className="inline font-mono">{value}</dd></div>)}</dl></details>
      {!receipt && <>
        <fieldset disabled={!!correct || !fresh} className="space-y-2"><legend className="mb-3 font-medium">{quiz?.question}</legend>
          {quiz?.choices.map((choice, index) => <button key={choice} type="button" aria-pressed={answer === index} onClick={() => { setAnswer(index); if (index !== quiz.answer) onMistake?.(); }} className={`${control} text-left hover:border-signal ${answer === index ? "border-signal" : ""}`}>{choice}</button>)}
        </fieldset>
        <p role="status" className="text-sm">{answer !== null ? correct ? `Correct. ${quiz?.feedback}` : "Try again. Look at the asset cost and fee shown above." : ""}</p>
        {!fresh && <p role="status" className="text-sm text-signal">This preview needs refreshing. Get a new quote to continue.</p>}
        <button type="button" disabled={!correct || !fresh} className="primary-action rounded-lg px-4 py-3 text-sm disabled:opacity-50" onClick={() => {
          if (!quoteIsFresh(quote)) { setNow(Date.now()); return; }
          setReceipt(quote); onMastered();
        }}>Record simulated buy</button>
      </>}
    </section>}
    {receipt && <section aria-label="Simulated buy receipt" className="space-y-3 rounded-xl border border-sage-ink/30 bg-sage p-4">
      <h3 className="font-semibold text-sage-ink">Simulated buy recorded</h3>
      <p className="text-sm">In this exercise, you receive approximately {displayDecimal(receipt.quantity, 8)} {receipt.asset.symbol} for {displayDecimal(receipt.total)} {receipt.asset.currency}, including the fee.</p>
      <p className="text-xs text-sage-ink">Practice receipt · Assumes the preview filled exactly · No real order or wallet transaction</p>
      <button type="button" className="text-sm underline underline-offset-4" onClick={invalidate}>Try another example</button>
    </section>}
  </div>;
}
