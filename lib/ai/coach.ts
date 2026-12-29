import {
  aiEnabled,
  cleanText,
  completeChat,
  parseJsonObject,
  type AiConfig,
  type AiMessage,
} from "./provider";

export const AI_HINT_LIMIT = 2;
export type HintKind = "factor" | "polynomial" | "roots" | "number" | "choice";
export type HintContext = {
  itemId: string;
  prompt: string;
  concept: string;
  conceptLabel: string;
  kind: HintKind;
  /** Local guardrail only. Never included in provider messages. */
  answer: string;
  /** Local guardrail only. Never included in provider messages. */
  patternAnswer?: string;
  options?: string[];
  staticHints: string[];
  /** Static and coaching hints already shown for this item. */
  shownHints: string[];
  level: number;
};
export type HintResult = {
  hint: string;
  source: "ai" | "fallback";
  model?: string;
};

/**
 * Provider input contains curriculum content and hint history only. Learner
 * identifiers, answers, reasoning and reflections are deliberately excluded.
 */
export function hintMessages(ctx: HintContext): AiMessage[] {
  const shown =
    ctx.shownHints
      .slice(-6)
      .map((hint) => `- ${cleanText(hint, 180)}`)
      .join("\n") || "- none";
  const system = [
    "You are a Socratic coaching assistant for secondary-school quadratic algebra practice.",
    "Give ONE brief hint that helps the learner take the next step.",
    "Never solve the problem, state the final answer, give a factored or expanded target expression, or name the correct multiple-choice option.",
    "Do not mention being an AI, do not ask for personal information, do not label the learner, and do not use markdown.",
    'Reply with JSON only: {"hint":"one or two sentences, at most 45 words"}.',
  ].join(" ");
  const user = [
    `Concept: ${ctx.conceptLabel}`,
    `Question: ${ctx.prompt}`,
    ctx.options?.length ? `Options: ${ctx.options.join(" | ")}` : "",
    `Hints already shown (do not repeat):\n${shown}`,
    `Coaching hint number ${ctx.level}: offer a different angle from the hints already shown.`,
  ]
    .filter(Boolean)
    .join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\s+/g, "")
    .replace(/\*/g, "")
    .replace(/[()]/g, "");
const escape = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Rejects hints that state the expected answer, a target expression or a confirmed root. */
export function hintLeaksAnswer(hint: string, ctx: HintContext): boolean {
  const text = normalize(hint);
  if (ctx.kind === "choice") {
    const letter = ctx.answer.trim().toUpperCase().slice(0, 1);
    if (
      new RegExp(
        `(?:answer|option|choice)\\s*(?:is|:)?\\s*\\(?${escape(letter)}\\)?(?![a-z0-9])`,
        "i",
      ).test(hint)
    )
      return true;
    const option = ctx.options?.find(
      (item) => item.trim().toUpperCase().slice(0, 1) === letter,
    );
    if (option) {
      const optionText = normalize(option.trim().slice(1));
      if (optionText.length >= 8 && text.includes(optionText)) return true;
    }
    return false;
  }
  const expected = normalize(ctx.answer);
  if (expected.length >= 2 && text.includes(expected)) return true;
  if (ctx.patternAnswer) {
    const pattern = normalize(ctx.patternAnswer);
    if (
      pattern.length >= 2 &&
      ["roots", "number"].includes(ctx.kind) &&
      text.includes(pattern)
    )
      return true;
  }
  if (
    ["factor", "polynomial", "roots"].includes(ctx.kind) &&
    /x\s*=\s*-?\d/.test(hint.replace(/[−–—]/g, "-"))
  )
    return true;
  if (ctx.kind === "roots") {
    const values = ctx.answer
      .split(",")
      .map((value) => normalize(value))
      .filter(Boolean);
    for (const value of values) {
      const token = escape(value);
      if (
        new RegExp(`(?:x|root)\\s*=?\\s*${token}(?![0-9/])`).test(text) ||
        new RegExp(`(?:^|[^0-9/])${token}(?![0-9/])`).test(text)
      )
        return true;
    }
  }
  return false;
}

/** Accepts only a short, plain-text hint that does not leak the answer. */
export function validateHint(raw: unknown, ctx: HintContext): string | null {
  if (typeof raw !== "string") return null;
  const rawTrimmed = raw.trim();
  // Check the leak rule before markdown cleanup so formatting cannot hide the answer.
  if (hintLeaksAnswer(rawTrimmed, ctx)) return null;
  const hint = cleanText(rawTrimmed, 400);
  if (!hint || hint.length < 8) return null;
  if (hint.split(/\s+/).length > 60) return null;
  if (hintLeaksAnswer(hint, ctx)) return null;
  return hint;
}

const fallbackByConcept: Record<string, string[]> = {
  FACTOR_SIGNS: [
    "Try expanding your candidate factors and compare the x-term you get with the middle coefficient in the question, including its sign.",
    "List pairs of numbers that multiply to the constant term, then check which pair also adds to the middle coefficient.",
  ],
  FACTOR_COEFFICIENTS: [
    "In (x + p)(x + q), the x-coefficient comes from p + q and the constant comes from p·q. Check both conditions separately.",
    "Multiply each term in the first factor by each term in the second, then collect the x-terms before comparing.",
  ],
  ZERO_PRODUCT: [
    "Remember that a product is zero whenever at least one factor is zero. Set each factor equal to zero on its own.",
    "Substitute your proposed value into each factor separately to see whether the whole product becomes zero.",
  ],
  ROOT_SUBSTITUTION: [
    "Check each candidate value in the original equation. The equation is satisfied only when the left side really equals zero.",
    "Look at each factor on its own and ask what value would make that single factor zero.",
  ],
};
const genericFallback =
  "Break the problem into one step, write down what that step tells you, and check it against the original expression.";

export function fallbackHint(ctx: HintContext): string {
  const pool = fallbackByConcept[ctx.concept] ?? [genericFallback];
  const shown = new Set(ctx.shownHints.map((hint) => hint.trim()));
  const next = pool.find((hint) => !shown.has(hint));
  if (next) return next;
  const nextStatic = ctx.staticHints.find((hint) => !shown.has(hint));
  return nextStatic ?? genericFallback;
}

export async function generateHint(
  config: AiConfig | undefined,
  ctx: HintContext,
): Promise<HintResult> {
  if (aiEnabled(config)) {
    const result = await completeChat(config, hintMessages(ctx), {
      maxTokens: 160,
      temperature: 0.3,
    });
    if (result.ok && result.text) {
      const parsed = parseJsonObject(result.text);
      const raw = typeof parsed?.hint === "string" ? parsed.hint : result.text;
      const hint = validateHint(raw, ctx);
      if (hint) return { hint, source: "ai", model: result.model };
    }
  }
  return { hint: fallbackHint(ctx), source: "fallback" };
}
