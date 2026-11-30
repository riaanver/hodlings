"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { goals, lesson, learningOrder, progressKey, readProgress, skills, learningKey, readLearning, recordAnswer, suggestedSkill, type LearningHistory, type Skill } from "@/lib/practice";
import LiveQuoteExercise from "@/components/LiveQuoteExercise";

const button = "rounded-sm border border-rule bg-card px-4 py-3 text-left text-sm hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export default function PracticeMission() {
  const params = useSearchParams();
  const query = params.get("symbol") ?? "";
  const assetId = params.get("assetId") ?? "";
  const symbol = /^[A-Z0-9.-]{1,16}$/.test(query) ? query : null;
  const [goal, setGoal] = useState<Skill | null>(null);
  const [plan, setPlan] = useState<Skill[]>([...skills]);
  const [feeMode, setFeeMode] = useState<"live" | "simulated">("live");
  const [step, setStep] = useState(0);
  const [budget, setBudget] = useState<20 | 50>(20);
  const [answer, setAnswer] = useState<number | null>(null);
  const [progress, setProgress] = useState<Skill[]>([]);
  const [history, setHistory] = useState<LearningHistory>({});
  const [review, setReview] = useState(false);
  const [storageNote, setStorageNote] = useState("");
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try { setProgress(readProgress(localStorage.getItem(progressKey))); setHistory(readLearning(localStorage.getItem(learningKey))); }
      catch { setStorageNote("This browser is blocking storage. You can still practice here."); }
    });
    return () => { active = false; };
  }, []);

  const skill = goal ? plan[step] : undefined;
  const current = skill ? lesson(skill, budget, review) : null;
  const correct = current !== null && answer === current.answer;

  function trackAnswer(skill: Skill, correct: boolean) {
    const updated = recordAnswer(history, skill, correct);
    setHistory(updated);
    try { localStorage.setItem(learningKey, JSON.stringify(recordAnswer(readLearning(localStorage.getItem(learningKey)), skill, correct))); }
    catch { setStorageNote("Learning history is available for this visit. This browser couldn’t save it."); }
  }

  function choose(index: number) {
    if (!current || !skill || correct) return;
    setAnswer(index);
    trackAnswer(skill, index === current.answer);
    if (index !== current.answer) return;
    const earned = [...new Set([...progress, skill])];
    setProgress(earned);
    try {
      const saved = readProgress(localStorage.getItem(progressKey));
      const merged = [...new Set([...saved, ...earned])];
      localStorage.setItem(progressKey, JSON.stringify(merged));
      setProgress(merged);
    } catch { setStorageNote("Progress is available for this visit. This browser couldn’t save it."); }
  }

  return <main className="page-wash min-h-dvh px-5 py-10">
    <div className="mx-auto max-w-xl space-y-6">
      <Link href="/" className="font-mono text-sm underline underline-offset-4">← Back to discovery</Link>
      <header className="space-y-3">
        <p className="inline-flex rounded-full border border-signal/30 bg-blush px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-signal">Practice mode · No money moves</p>
        <h1 className="font-semibold tracking-tight text-5xl leading-none">My first trade</h1>
        <p className="text-sm text-faded">{symbol ? `Explore the basics with ${symbol} as your starting point. ` : ""}Learn with live quote previews and guided simulations. Practice fills and sale receipts are simulated. You can stop at any point.</p>
      </header>

      {!goal ? <section className="space-y-3" aria-labelledby="practice-goal">
        <h2 id="practice-goal" className="font-semibold tracking-tight text-3xl">What would make you feel more confident?</h2>
        <p className="text-sm text-faded">{history[suggestedSkill(progress, history)]?.needsReview ? "Your last answers suggest another example would help with this skill. You can choose any goal." : progress.length === skills.length ? "You’ve practiced every skill. Review a live quote or revisit any goal." : "Your next suggestion focuses on an unfinished skill. Choose the goal that matters to you."}</p>
        {skills.map(item => <button key={item} type="button" className={`block w-full ${button} ${item === suggestedSkill(progress, history) ? "border-signal" : ""}`} onClick={() => { setGoal(item); setPlan(learningOrder(item, progress)); setReview(!!history[item]?.needsReview); if (history[item]?.needsReview) setBudget(50); setStep(0); setAnswer(null); }}>{goals[item].goal} →<span className="mt-1 block text-xs text-faded">{item === suggestedSkill(progress, history) ? "Suggested next · " : ""}{history[item]?.needsReview ? "Try a different example" : progress.includes(item) ? "Review this skill" : "Skill to practice"}</span></button>)}
        <Link href={{ pathname: "/trade", query: { assetId, symbol: symbol ?? "" } }} className="primary-action inline-block rounded-lg px-4 py-3 text-sm">Walk through a complete trade →</Link>
      </section> : current && skill ? <section key={skill} className="discovery-panel space-y-4 rounded-2xl border border-rule p-5 sm:p-7" aria-labelledby="practice-lesson">
        <p className="font-mono text-xs uppercase tracking-widest text-faded">Lesson {step + 1} of {plan.length}</p>
        <h2 id="practice-lesson" className="font-semibold tracking-tight text-3xl">{goals[skill].title}</h2>
        {skill === "fees" && <div className="flex flex-wrap gap-2" aria-label="Quote exercise type">{(["live", "simulated"] as const).map(mode => <button key={mode} type="button" aria-pressed={feeMode === mode} className={`${button} ${feeMode === mode ? "border-signal" : ""}`} onClick={() => { setFeeMode(mode); setAnswer(null); }}>{mode === "live" ? "Live quote exercise" : "Simulated example"}</button>)}</div>}
        {skill === "fees" && feeMode === "live" ? <LiveQuoteExercise initialAssetId={assetId} initialSymbol={symbol} onMistake={() => trackAnswer("fees", false)} onMastered={() => choose(current.answer)} /> : <>
        <p>{current.explanation}</p>
        {skill === "fees" && <fieldset className="flex flex-wrap gap-3" disabled={correct}>
          <legend className="mb-2 font-mono text-xs text-faded">Try a different practice budget</legend>
          {([20, 50] as const).map(amount => <button key={amount} type="button" className={`${button} ${budget === amount ? "border-ink" : ""}`} aria-pressed={budget === amount} onClick={() => { setBudget(amount); setAnswer(null); }}>{amount} USDC</button>)}
        </fieldset>}
        {current.amounts && <dl className="divide-y divide-rule border-y border-rule text-sm">{current.amounts.map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2"><dt>{label}</dt><dd className="font-mono text-right">{value}</dd></div>)}</dl>}
        <fieldset className="space-y-2" disabled={correct}>
          <legend className="mb-2 font-medium">{current.question}</legend>
          {current.choices.map((choice, index) => <button key={choice} type="button" className={`block w-full ${button} ${answer === index ? "border-ink" : ""}`} onClick={() => choose(index)}>{choice}</button>)}
        </fieldset>
        <p role="status" className={answer === null ? "sr-only" : `rounded-lg px-3 py-2.5 text-sm ${correct ? "bg-sage text-sage-ink" : "bg-blush text-signal"}`}>{answer !== null && `${correct ? "Correct." : "Try again."} ${current.feedback}`}</p>
        </>}
        {correct && <div className="flex flex-wrap items-center gap-4">
          <button type="button" className="primary-action rounded-lg px-4 py-3 text-sm font-medium" onClick={() => { setReview(!!history[plan[step + 1]]?.needsReview); setStep(step + 1); setAnswer(null); }}>{step + 1 === plan.length ? "Finish mission" : "Continue learning"}</button>
          <Link href="/" className="text-sm underline">Stop here</Link>
        </div>}
      </section> : <section className="space-y-3 rounded-sm border border-rule bg-card p-5">
        <h2 className="font-semibold tracking-tight text-3xl">You finished the mission</h2>
        <p>Take these skills with you the next time you review a trade. There’s no need to place one to keep your progress.</p>
        <button type="button" className={button} onClick={() => { setGoal(null); setStep(0); setAnswer(null); }}>Practice again</button>
      </section>}

      <aside className="space-y-3 rounded-xl border border-rule bg-card/60 p-5" aria-labelledby="practice-skills">
        <h2 id="practice-skills" className="font-semibold tracking-tight text-2xl">Your skills · {progress.length}/{skills.length}</h2>
        <div className="flex gap-2" aria-hidden="true">{skills.map(item => <span key={item} className={`h-1 flex-1 rounded-full ${progress.includes(item) ? "bg-signal" : "bg-rule"}`} />)}</div>
        <ul className="space-y-1 text-sm">{skills.map(item => <li key={item}><span className={progress.includes(item) ? "text-signal" : "text-faded"}>{progress.includes(item) ? "Earned" : "To practice"}</span> · {goals[item].achievement}</li>)}</ul>
        <p className="text-xs text-faded" role="status">{storageNote || "Progress stays in this browser. No streaks or deadlines."}</p>
      </aside>
    </div>
  </main>;
}
