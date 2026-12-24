import {
  aiEnabled,
  cleanText,
  completeChat,
  parseJsonObject,
  type AiConfig,
  type AiMessage,
} from "./provider";

export type PlanCompletion = "complete" | "teacher_review" | "other";
export type PlanMastery = {
  concept: string;
  label: string;
  status: "not_checked" | "needs_review" | "criterion_met";
  correct: number;
  required: number;
};
export type PlanHypothesis = {
  id: string;
  label: string;
  status: string;
  reviewed?: string | null;
};
export type PlanInput = {
  objective: string;
  completion: PlanCompletion;
  attemptsCount: number;
  mastery: PlanMastery[];
  hypotheses: PlanHypothesis[];
};
export type StudyPlan = {
  summary: string;
  steps: string[];
  caveat: string;
};
export type PlanResult = {
  plan: StudyPlan;
  source: "ai" | "fallback";
  model?: string;
};

export const PLAN_CAVEAT =
  "Based only on your recorded responses in this assignment. This is a study suggestion, not a diagnosis or a guarantee of mastery.";

/**
 * Provider input contains only the assignment objective, aggregate mastery
 * statuses and hypothesis labels. It never includes names, aliases, answers,
 * reasoning, reflections or raw events.
 */
export function planMessages(input: PlanInput): AiMessage[] {
  const system = [
    "You are a study-plan assistant for secondary-school quadratic algebra.",
    "Use only the summary data provided. Do not diagnose the learner, do not promise mastery, and do not mention being an AI.",
    "Reply with JSON only: {\"summary\":\"...\",\"steps\":[\"...\"]}.",
    "Write a summary of at most 45 words and 2 to 4 short, actionable steps of at most 25 words each. Plain text, no markdown.",
  ].join(" ");
  const payload = {
    objective: input.objective,
    completion: input.completion,
    attemptsCount: input.attemptsCount,
    mastery: input.mastery.map((m) => ({
      concept: m.label,
      status: m.status,
      correct: m.correct,
      required: m.required,
    })),
    hypotheses: input.hypotheses.map((h) => ({
      misconception: h.id,
      description: h.label,
      status: h.status,
      teacherReview: h.reviewed ?? "none",
    })),
  };
  return [
    { role: "system", content: system },
    { role: "user", content: JSON.stringify(payload) },
  ];
}

const misconceptionTips: Record<string, string> = {
  FACTOR_SIGN_ERROR:
    "When factoring or expanding, write the sum and product of the factor constants separately and check the sign of the middle coefficient.",
  ZERO_PRODUCT_MISUNDERSTANDING:
    "For a zero product, set each factor equal to zero separately, then substitute each value back into the original equation.",
};

export function fallbackPlan(input: PlanInput): StudyPlan {
  const summary =
    input.completion === "complete"
      ? "You completed the assigned reassessment questions. Keep retrieval active so the ideas stay fresh."
      : input.completion === "teacher_review"
        ? "Your teacher needs to review the evidence before your next step is set."
        : "Review your feedback and keep practising one step at a time.";
  const steps: string[] = [];
  const add = (step: string) => {
    if (step && !steps.includes(step) && steps.length < 4) steps.push(step);
  };
  if (input.completion === "teacher_review")
    add(
      "Ask your teacher to review the evidence with you and confirm the next step.",
    );
  for (const hypothesis of input.hypotheses) {
    if (hypothesis.reviewed === "reject") continue;
    const tip = misconceptionTips[hypothesis.id];
    if (!tip) continue;
    if (hypothesis.status === "supported")
      add(`Practice focus: ${tip}`);
    else if (
      ["possible", "insufficient_evidence", "conflicting_evidence"].includes(
        hypothesis.status,
      )
    )
      add(
        `Check this idea on a fresh example: ${tip.charAt(0).toLowerCase()}${tip.slice(1)}`,
      );
  }
  for (const m of input.mastery) {
    if (m.status === "needs_review")
      add(
        `Revisit ${m.label}: review the worked feedback, then try a fresh example without hints.`,
      );
  }
  for (const m of input.mastery) {
    if (m.status === "not_checked")
      add(
        `Reassessment for ${m.label} has not been checked yet; complete a fresh independent check when your teacher assigns one.`,
      );
  }
  if (input.mastery.some((m) => m.status === "criterion_met"))
    add(
      "Keep retrieval going: redo one mixed problem set later without hints.",
    );
  add(
    "Explain one example aloud or in writing, naming the step you check first.",
  );
  add(
    "Try a new mixed problem and compare your result with the worked feedback.",
  );
  return { summary, steps: steps.slice(0, 4), caveat: PLAN_CAVEAT };
}

export async function generatePlan(
  config: AiConfig | undefined,
  input: PlanInput,
): Promise<PlanResult> {
  if (aiEnabled(config)) {
    const result = await completeChat(config, planMessages(input), {
      maxTokens: 400,
      temperature: 0.25,
    });
    if (result.ok && result.text) {
      const parsed = parseJsonObject(result.text);
      const summary = cleanText(parsed?.summary, 360);
      const steps = Array.isArray(parsed?.steps)
        ? parsed.steps
            .map((step) => cleanText(step, 240))
            .filter((step) => step.length > 0)
        : [];
      if (
        summary &&
        summary.split(/\s+/).length <= 70 &&
        steps.length >= 2 &&
        steps.length <= 4
      )
        return {
          plan: { summary, steps, caveat: PLAN_CAVEAT },
          source: "ai",
          model: result.model,
        };
    }
  }
  return { plan: fallbackPlan(input), source: "fallback" };
}
