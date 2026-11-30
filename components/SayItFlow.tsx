"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SaveDiscoveryButton from "./SaveDiscoveryButton";
import GmailFloatingButton from "./GmailFloatingButton";
import AssetCard from "./AssetCard";
import LiveClock from "./LiveClock";
import MicButton from "./MicButton";
import TickerStrip from "./TickerStrip";
import UnavailableList from "./UnavailableList";
import useDiscovery from "@/hooks/useDiscovery";
import { discoveryText } from "@/lib/discovery";
import { toFrontendMatch } from "@/lib/frontend-adapter";

type Phase = "idle" | "listening" | "review" | "loading" | "results";
const EXAMPLES = ["I play Roblox and watch Netflix", "I shop at Lululemon and use Instagram"];
const MIC_HINTS: Record<Phase, string> = {
  idle: "Tap and tell me what you use", listening: "Listening… tap to stop",
  review: "Review your brands before continuing.", loading: "Checking the catalog…", results: "",
};

export default function SayItFlow() {
  const { text: transcript, result: apiResult, emailBrands, busy, listening, speechSupported, notice, audioUrl, draftRestored, attachAudio, changeText, changeEmailBrands, startListening: beginListening, stopListening: endListening, findCompanies, createSpeech, saveDraft, reset } = useDiscovery();
  const [reviewing, setReviewing] = useState(false);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [catalogSource, setCatalogSource] = useState<"live" | "fallback" | "unavailable" | null>(null);
  const typed = transcript;
  const setTyped = changeText;
  const result = apiResult ? toFrontendMatch(apiResult) : null;
  const phase: Phase = listening ? "listening" : result ? "results" : busy ? "loading" : reviewing || emailBrands.length || draftRestored ? "review" : "idle";

  useEffect(() => {
    const controller = new AbortController();
    function refresh() { return fetch("/api/catalog", { signal: controller.signal, cache: "no-store" }).then(response => {
      if (!response.ok) throw new Error("Catalog unavailable");
      return response.json();
    }).then(data => {
      setSymbols(data.assets.map((asset: { symbol: string }) => asset.symbol));
      setCatalogSource(data.source === "live" ? "live" : "fallback");
    }).catch(() => { if (!controller.signal.aborted) setCatalogSource("unavailable"); }); }
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  function startListening() { setReviewing(true); beginListening(); }
  function stopListening() { endListening(); }
  function findStocks(text: string) {
    if (busy || listening) return;
    setReviewing(true);
    changeText(text);
    void findCompanies(text);
  }
  function startOver() { if (busy || listening) return; reset(); setReviewing(false); }
  return (
    <div className="page-wash flex min-h-dvh flex-col">
      <header className="border-b border-rule bg-paper/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-4 sm:px-8">
        <button
          type="button"
          onClick={startOver}
          disabled={busy || listening}
          aria-label="hodlings, start over"
          className="flex items-center gap-2.5 text-xl font-semibold tracking-tight hover:text-signal"
        >
          <span className="grid size-8 place-items-center rounded-lg border border-signal/30 bg-blush text-signal" aria-hidden="true"><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 12h3l2-5 4 10 2-5h5" /></svg></span>
          hodlings
        </button>
        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-faded">
          <Link href="/practice" className="hover:text-ink">Practice</Link>
          <Link href="/trade" className="hover:text-ink">Trade journey</Link>
          <Link href="/saved" className="hover:text-ink">Saved discoveries</Link>
        </nav>
        <div className="hidden lg:block"><LiveClock /></div>
        </div>
      </header>

      <main
        className="mx-auto w-full max-w-7xl flex-1 px-5 pb-12 pt-10 sm:px-8 lg:pt-16"
      >
        <div className={phase === "idle" ? "grid items-center gap-10 lg:grid-cols-[1fr_0.9fr] lg:gap-16" : "mx-auto max-w-4xl"}>
          {phase === "idle" && <section aria-labelledby="discovery-title">
            <p className="mb-5 font-mono text-xs font-medium uppercase tracking-[0.19em] text-signal">Investing discovery · Built for beginners</p>
            <h1 id="discovery-title" className="max-w-xl text-balance text-[clamp(2.65rem,5.4vw,5.15rem)] font-semibold leading-[1.01] tracking-[-0.055em]">Discover the brands <span className="text-signal">behind your day.</span></h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-faded sm:text-lg">Say or type the brands you use. Find the companies behind them, then practice reading a trade before putting money on the line.</p>
            <Link href="/practice" className="primary-action mt-7 inline-flex items-center gap-3 rounded-lg px-5 py-3 text-sm font-medium">Practice your first trade <span aria-hidden="true">→</span></Link>
          </section>}

        {phase !== "results" && <section aria-label="Discover companies" className="discovery-panel flex min-w-0 flex-col items-center rounded-2xl border border-rule p-5 text-center sm:p-8">
          <div className="flex w-full items-center justify-between gap-3 border-b border-rule pb-4 text-left">
            <h2 className="text-base font-semibold">Brand discovery</h2>
            <span className="rounded-full border border-rule bg-paper/60 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-faded">Voice or text</span>
          </div>
        {phase !== "loading" && (
          <div className="relative flex w-full flex-col items-center gap-6 pt-11">
            <div aria-hidden="true" className="signal-field pointer-events-none absolute inset-x-0 top-1 h-44" />
            <MicButton
              listening={phase === "listening"}
              disabled={busy || speechSupported === false}
              onClick={phase === "listening" ? stopListening : startListening}
            />
            <p className="font-mono text-[clamp(0.8125rem,1.3vw,1rem)] text-faded" aria-live="polite">
              {MIC_HINTS[phase]}
            </p>
          </div>
        )}

        {phase !== "loading" && <p className="mt-3 max-w-sm text-xs leading-relaxed text-faded">
          {speechSupported === false ? "Voice input is unavailable here. Type below or try Chrome or Edge." : "Your browser may send audio to its speech recognition provider. Listening starts only when you press the mic."}
        </p>}
        <p role="status" aria-live="polite" className={notice ? "mt-4 max-w-xl text-sm text-signal" : "sr-only"}>{notice}</p>

        {phase === "idle" && (
          <>
            <form
              className="mt-6 flex w-full items-center gap-2 rounded-lg border border-rule bg-paper/75 p-1.5 focus-within:border-signal"
              onSubmit={(e) => {
                e.preventDefault();
                findStocks(typed);
              }}
            >
              <label htmlFor="typed" className="sr-only">
                Or type the brands you use
              </label>
              <input
                id="typed"
                value={typed}
                maxLength={2000}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="or type it: “I watch Netflix…”"
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm placeholder:text-faded focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Find my stocks"
                className="primary-action grid size-9 shrink-0 place-items-center rounded-md text-lg disabled:opacity-40"
                disabled={!discoveryText(typed, emailBrands)}
              >
                →
              </button>
            </form>

            <div className="mt-[3vh] flex w-full flex-col items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-faded">
                Or try one
              </span>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => findStocks(example)}
                    className="rounded-full border border-rule bg-paper/50 px-3 py-1.5 text-xs text-faded hover:border-signal/50 hover:text-ink"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {phase === "listening" && (
          <p className="mt-10 max-w-xl font-mono text-lg">
            {transcript}
            <span className="caret ml-0.5 inline-block h-5 w-2 translate-y-0.5 bg-ink" />
          </p>
        )}

        {phase === "review" && (
          <form className="mt-10 w-full max-w-xl text-left" onSubmit={event => {
            event.preventDefault();
            findStocks(transcript);
          }}>
            <label
              htmlFor="transcript"
              className="font-mono text-xs uppercase tracking-[0.2em] text-faded"
            >
              What I heard
            </label>
            <textarea
              id="transcript"
              value={transcript}
              maxLength={2000}
              onChange={(e) => changeText(e.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (discoveryText(transcript, emailBrands)) event.currentTarget.form?.requestSubmit();
                }
              }}
              rows={3}
              className="mt-2 w-full resize-none rounded-sm border border-rule bg-card p-4 font-mono text-base focus:border-ink focus:outline-none"
            />
            <p className="mt-2 font-mono text-xs text-faded">Enter to discover · Shift+Enter for a new line</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={!discoveryText(transcript, emailBrands)}
                className="primary-action rounded-lg px-5 py-3 text-sm font-medium disabled:opacity-40"
              >
                Find my stocks →
              </button>
              <button
                type="button"
                onClick={startListening}
                className="rounded-sm border border-ink/30 px-5 py-3 font-mono text-sm hover:border-ink"
              >
                Say it again
              </button>
            </div>
          </form>
        )}

        {phase === "loading" && (
          <div className="mt-10 w-full max-w-sm space-y-3 text-left font-mono text-xs uppercase tracking-[0.2em] text-faded">
            {["Reading your reviewed brands", "Finding parent companies", "Checking the available catalog"].map(
              (step, i) => (
                <p
                  key={step}
                  className="flex animate-pulse justify-between border-b border-dashed border-rule pb-2"
                  style={{ animationDelay: `${i * 200}ms` }}
                >
                  <span>{step}</span>
                  <span>…</span>
                </p>
              ),
            )}
          </div>
        )}
        </section>}

        {phase === "results" && result && (
          <section className="w-full text-left" aria-labelledby="results-title">
            <p className="mb-3 font-mono text-xs uppercase tracking-widest text-signal">Discovery results</p>
            <h1 id="results-title" className="mb-6 text-4xl font-semibold tracking-tight sm:text-5xl">Companies to explore</h1>
            <p role="status" className="text-sm text-signal">{notice}</p>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-faded">
              You said
            </p>
            <p className="mt-1 font-mono text-sm">&ldquo;{transcript}&rdquo;</p>

            <p className="mt-4 text-lg leading-relaxed text-faded" aria-live="polite">
              {result.spokenSummary}
            </p>

            <p className="mt-3 font-mono text-xs text-faded">{apiResult?.source === "grok" ? "Explanations generated with Grok." : "Matched using the curated brand catalog."}</p>
            {!!result.available.length && <SaveDiscoveryButton key={result.available.map(asset => asset.symbol).join(",")} companies={result.available} />}
            <button type="button" disabled={busy} onClick={createSpeech} className="mt-4 rounded-sm border border-ink/30 px-5 py-3 font-mono text-sm disabled:opacity-40">{busy ? "Creating audio…" : "Create spoken summary"}</button>
            {audioUrl && <audio ref={attachAudio} controls src={audioUrl} className="mt-4 w-full" aria-label="Spoken discovery summary" />}

            {result.available.length > 0 && (
              <section className="mt-8">
                <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-faded">
                  Companies to explore · {result.available.length}
                </h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {result.available.map((asset) => (
                    <AssetCard key={asset.assetId} asset={asset} />
                  ))}
                </div>
              </section>
            )}

            <UnavailableList brands={result.unavailable} />

            <button
              type="button"
              onClick={startOver}
              className="mt-10 rounded-sm border border-ink/30 px-5 py-3 font-mono text-sm hover:border-ink"
            >
              ← Start over
            </button>
          </section>
        )}
        </div>
        {phase === "idle" && <section aria-label="How Hodlings works" className="mt-12 grid divide-y divide-rule border-y border-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:mt-16">
          {[
            ["01", "Discover", "Start with a brand you already know."],
            ["02", "Practice", "Learn what a quote and fees mean."],
            ["03", "Review", "Read a simulated fill and rehearse an exit."],
          ].map(([number, title, description]) => <div key={number} className="flex gap-4 py-5 sm:px-4 lg:px-6">
            <span className="pt-0.5 font-mono text-xs text-signal">{number}</span>
            <div><h2 className="text-sm font-semibold">{title}</h2><p className="mt-1 text-xs leading-relaxed text-faded">{description}</p></div>
          </div>)}
        </section>}
      </main>

      <footer className="mx-auto mb-6 w-full max-w-3xl space-y-3 px-[clamp(1rem,4vw,3rem)] text-center font-mono text-xs text-faded">
        {!!emailBrands.length && <p>{emailBrands.length} reviewed Gmail {emailBrands.length === 1 ? "brand" : "brands"} included. <button type="button" disabled={busy || listening} onClick={() => { changeEmailBrands([]); setReviewing(true); }} className="underline disabled:opacity-40">Clear</button></p>}
        {catalogSource && <p>{catalogSource === "live" ? "● Live True Markets catalog · refreshes every 60s" : catalogSource === "fallback" ? "Saved catalog · live connection unavailable" : "Catalog connection unavailable"}</p>}
        <p>Reviewed input may be sent to Grok. Educational discovery, not investment advice.</p>
      </footer>
      <TickerStrip symbols={symbols} />
      <GmailFloatingButton disabled={busy || listening} onNavigate={saveDraft} />
    </div>
  );
}
