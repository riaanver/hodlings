export const skills = ["ownership", "fees", "exit"] as const;
export type Skill = (typeof skills)[number];
export const progressKey = "hodlings-practice-progress-v1";
export const learningKey = "hodlings-learning-history-v1";
export type LearningHistory = Partial<Record<Skill, { mistakes: number; correct: number; needsReview: boolean }>>;

export function readLearning(raw: string | null): LearningHistory {
  try {
    const value = JSON.parse(raw ?? "{}");
    const result: LearningHistory = {};
    for (const skill of skills) {
      const row = value?.[skill];
      if (row && Number.isInteger(row.mistakes) && row.mistakes >= 0 && Number.isInteger(row.correct) && row.correct >= 0 && typeof row.needsReview === "boolean") result[skill] = row;
    }
    return result;
  } catch { return {}; }
}

export function recordAnswer(history: LearningHistory, skill: Skill, correct: boolean): LearningHistory {
  const current = history[skill] ?? { mistakes: 0, correct: 0, needsReview: false };
  return { ...history, [skill]: { mistakes: current.mistakes + (correct ? 0 : 1), correct: current.correct + (correct ? 1 : 0), needsReview: !correct } };
}

export function suggestedSkill(progress: readonly Skill[], history: LearningHistory): Skill {
  return skills.find(skill => history[skill]?.needsReview) ?? skills.find(skill => !progress.includes(skill)) ?? "fees";
}

export const goals: Record<Skill, { goal: string; title: string; achievement: string }> = {
  ownership: { goal: "Understand what I would own", title: "Know what you own", achievement: "I can distinguish a token from a share" },
  fees: { goal: "Avoid surprise costs", title: "Read a quote", achievement: "I can calculate the total cost" },
  exit: { goal: "Know how to get out", title: "Read a sale receipt", achievement: "I can explain where the proceeds go" },
};

export function lessonOrder(first: Skill): Skill[] {
  return [first, ...skills.filter(skill => skill !== first)];
}

export function learningOrder(first: Skill, progress: readonly Skill[]): Skill[] {
  return lessonOrder(first).filter(skill => skill === first || !progress.includes(skill));
}

export function readProgress(raw: string | null): Skill[] {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return Array.isArray(value) ? skills.filter(skill => value.includes(skill)) : [];
  } catch { return []; }
}

const money = (cents: number) => `${(cents / 100).toFixed(2)} USDC`;

export function lesson(skill: Skill, budget: 20 | 50, review = false) {
  if (review && skill === "ownership") return {
    explanation: "Let’s try a new example. Two tokens can follow the same company while having different issuers, custody terms, and holder rights.",
    question: "Before choosing between those tokens, what should you compare?",
    choices: ["Their product terms, issuer and holder rights", "Only the familiar company logo", "Whichever token appeared first"],
    answer: 0,
    feedback: "The same company exposure can come through different products. Check each product’s terms and issuer.",
  };
  if (review && skill === "exit") return {
    explanation: "Try another exit example. A sale receipt shows 12 USDC received after all fees.",
    question: "What is still needed if your goal is money in a bank account?",
    choices: ["Nothing; USDC is automatically a bank deposit", "A supported withdrawal or cash-out step", "Buy another token immediately"],
    answer: 1,
    feedback: "Sale proceeds in a wallet and a bank deposit are different steps. Cash-out availability and costs depend on the service.",
  };
  if (skill === "ownership") return {
    explanation: "A token can track a stock’s value. Its terms determine what rights you get, including whether you can vote or receive payments.",
    question: "A token tracks a company’s stock price. What can you conclude about voting rights?",
    choices: ["The token always gives me a vote.", "I need to check the terms of this specific token.", "The company name tells me what rights I get."],
    answer: 1,
    feedback: "Price exposure alone doesn’t tell you what rights the token gives you. Check the product terms.",
  };

  if (skill === "fees") {
    const total = budget * 100;
    const fee = 20;
    return {
      explanation: "A quote estimates what the trade would cost before you confirm. In this practice quote, the fee is listed separately from the asset cost.",
      amounts: [["Asset cost", money(total - fee)], ["Fee", money(fee)]],
      question: "How much would leave your wallet if this practice order filled exactly as quoted?",
      choices: [money(total - fee), money(total + fee), money(total)],
      answer: 2,
      feedback: `Add the asset cost and the fee: ${money(total - fee)} + ${money(fee)} = ${money(total)}.`,
    };
  }

  return {
    explanation: "The quote is an estimate. The fill is what actually traded. In this example, the sale settled in USDC, a token designed to track the U.S. dollar.",
    amounts: [["Estimated proceeds", "18.90 USDC"], ["Actual proceeds after fees", "18.70 USDC"], ["Destination", "Practice wallet"]],
    question: "What did this simulated sale leave you with?",
    choices: ["18.70 USDC in the practice wallet", "18.90 USDC in the practice wallet", "$18.70 deposited in a bank account"],
    answer: 0,
    feedback: "Use the actual proceeds on the receipt. Selling into USDC adds USDC to the wallet; it doesn’t deposit cash in a bank account.",
  };
}
