import {
  aiEnabled,
  cleanText,
  completeChat,
  parseJsonObject,
  type AiConfig,
  type AiMessage,
} from "./provider";

export type InsightHypothesis = {
  id: string;
  label: string;
  supported: number;
  unresolved: number;
  rejected: number;
  noEvidence: number;
};
export type InsightMastery = {
  concept: string;
  label: string;
  criterionMet: number;
  needsReview: number;
  notChecked: number;
};
export type InsightInput = {
  objective: string;
  mode: string;
  synthetic: boolean;
  policyVersion: string;
  learnerCount: number;
  learnersWithAttempts: number;
  completeCount: number;
  teacherReviewCount: number;
  hypotheses: InsightHypothesis[];
  mastery: InsightMastery[];
  hints: {
    staticHints: number;
    coachingHints: number;
    attemptsWithHints: number;
  };
};
export type ClassInsights = {
  headline: string;
  findings: string[];
  nextSteps: string[];
  caveat: string;
};
export type InsightResult = {
  insights: ClassInsights;
  source: "ai" | "fallback";
  model?: string;
};

export const INSIGHTS_CAVEAT =
  "Aggregate observations only. Hypotheses are possibilities for teacher review, not diagnoses, and completion does not establish lasting learning.";

/**
 * Provider input contains aggregate counts only. No learner identifiers,
 * aliases, answers, reasoning, reflections or per-learner records are included.
 */
export function insightMessages(input: InsightInput): AiMessage[] {
  const system = [
    "You are a classroom-insights assistant for secondary-school quadratic algebra.",
    "Summarize only the aggregate counts provided. Do not infer identities and do not diagnose individual learners.",
    "Do not claim lasting learning or guaranteed mastery, and do not mention being an AI.",
    "Reply with JSON only: {\"headline\":\"...\",\"findings\":[\"...\"],\"nextSteps\":[\"...\"]}.",
    "Use a headline of at most 18 words, 3 to 5 findings and 3 to 5 next steps, each at most 28 words. Plain text, no markdown.",
  ].join(" ");
  return [
    { role: "system", content: system },
    { role: "user", content: JSON.stringify(input) },
  ];
}

const clampList = (items: string[], max: number) => items.slice(0, max);

export function fallbackInsights(input: InsightInput): ClassInsights {
  const started = input.learnersWithAttempts;
  const headline = input.learnerCount
    ? started
      ? `${started} of ${input.learnerCount} learners have started; ${input.completeCount} completed and ${input.teacherReviewCount} need teacher review.`
      : `${input.learnerCount} learners are enrolled; no learner attempts have been recorded yet.`
    : "No learner evidence has been recorded for this assessment yet.";
  const findings: string[] = [];
  if (!input.learnerCount) {
    findings.push(
      "No enrolled learners have evidence in this assessment, so no instructional pattern can be described yet.",
    );
  } else {
    findings.push(
      `${started} of ${input.learnerCount} enrolled learners have at least one recorded attempt.`,
    );
    findings.push(
      `${input.completeCount} learner(s) completed the current reassessment path and ${input.teacherReviewCount} are flagged for teacher review.`,
    );
  }
  for (const h of input.hypotheses) {
    findings.push(
      `${h.label.replace(/\.$/, "")}: ${h.supported} supported, ${h.unresolved} unresolved, ${h.rejected} rejected by teacher, ${h.noEvidence} with no evidence.`,
    );
  }
  for (const m of input.mastery) {
    findings.push(
      `${m.label}: ${m.criterionMet} met criteria, ${m.needsReview} need review, ${m.notChecked} not yet checked.`,
    );
  }
  findings.push(
    input.hints.attemptsWithHints
      ? `${input.hints.attemptsWithHints} attempt(s) used hints (${input.hints.staticHints} static hints, ${input.hints.coachingHints} coaching hints).`
      : "No hints have been recorded in this assessment.",
  );
  const filteredFindings = clampList(
    findings.map((f) => f.trim()).filter(Boolean),
    5,
  );
  while (filteredFindings.length < 3)
    filteredFindings.push(
      "These counts describe observed responses only and cannot establish lasting learning.",
    );

  const nextSteps: string[] = [];
  const add = (step: string) => {
    if (step && !nextSteps.includes(step) && nextSteps.length < 5)
      nextSteps.push(step);
  };
  if (!input.learnerCount)
    add(
      "Invite learners to join the class and open the assignment before interpreting class patterns.",
    );
  if (input.teacherReviewCount)
    add(
      `Review the ${input.teacherReviewCount} learner record(s) flagged for teacher review before drawing conclusions.`,
    );
  for (const h of input.hypotheses) {
    if (h.supported)
      add(
        `Prepare the matching intervention for ${h.label.replace(/\.$/, "").toLowerCase()} and reassess with unfamiliar items.`,
      );
  }
  for (const m of input.mastery) {
    if (m.needsReview)
      add(
        `Plan a short review of ${m.label} for the ${m.needsReview} learner(s) whose evidence needs review.`,
      );
  }
  add(
    "Reassess with unfamiliar items under the same conditions before claiming mastery.",
  );
  add(
    "Check whether learners who used hints can solve a fresh item without hints.",
  );
  add(
    "Keep the next task short and review the response evidence after it is submitted.",
  );
  while (nextSteps.length < 3)
    nextSteps.push(
      "Collect another round of evidence before changing the instructional plan.",
    );
  return {
    headline,
    findings: filteredFindings,
    nextSteps: nextSteps.slice(0, 5),
    caveat: INSIGHTS_CAVEAT,
  };
}

export async function generateInsights(
  config: AiConfig | undefined,
  input: InsightInput,
): Promise<InsightResult> {
  if (aiEnabled(config)) {
    const result = await completeChat(config, insightMessages(input), {
      maxTokens: 520,
      temperature: 0.2,
    });
    if (result.ok && result.text) {
      const parsed = parseJsonObject(result.text);
      const headline = cleanText(parsed?.headline, 200);
      const cleanList = (value: unknown) =>
        Array.isArray(value)
          ? value
              .map((item) => cleanText(item, 300))
              .filter((item) => item.length > 0)
          : [];
      const findings = cleanList(parsed?.findings);
      const nextSteps = cleanList(parsed?.nextSteps);
      if (
        headline &&
        headline.split(/\s+/).length <= 30 &&
        findings.length >= 3 &&
        findings.length <= 5 &&
        nextSteps.length >= 3 &&
        nextSteps.length <= 5
      )
        return {
          insights: {
            headline,
            findings,
            nextSteps,
            caveat: INSIGHTS_CAVEAT,
          },
          source: "ai",
          model: result.model,
        };
    }
  }
  return { insights: fallbackInsights(input), source: "fallback" };
}
