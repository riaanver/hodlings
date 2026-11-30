import { Suspense } from "react";
import type { Metadata } from "next";
import TradeJourney from "@/components/TradeJourney";

export const metadata: Metadata = { title: "Guided trade journey | Hodlings" };
export default function TradePage() {
  return <Suspense fallback={<p className="p-6">Preparing your trade journey…</p>}><TradeJourney /></Suspense>;
}
