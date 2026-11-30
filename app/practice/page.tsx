import type { Metadata } from "next";
import { Suspense } from "react";
import PracticeMission from "@/components/PracticeMission";

export const metadata: Metadata = { title: "My first trade | Hodlings" };

export default function PracticePage() {
  return <Suspense fallback={<p className="p-6">Loading your practice mission…</p>}><PracticeMission /></Suspense>;
}
