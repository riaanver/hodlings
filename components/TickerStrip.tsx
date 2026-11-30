// Decorative sample of symbols from the current catalog.
export default function TickerStrip({ symbols }: { symbols: string[] }) {
  const sample = [...new Set(symbols)].slice(0, 20);
  // Repeat so one copy is wider than the screen, then render it twice for a seamless loop.
  const row = Array.from({ length: 4 }, () => sample).flat();

  return (
    <div
      aria-hidden
      className="overflow-hidden border-t border-dashed border-rule py-3 font-mono text-xs tracking-[0.3em] text-faded"
    >
      <div className="ticker-track flex w-max" style={{ animationDuration: `${Math.max(120, row.length * 6)}s` }}>
        {[0, 1].map((copy) => (
          <div key={copy} className="flex">
            {row.map((symbol, i) => (
              <span key={i} className="px-4">
                {symbol} ·
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
