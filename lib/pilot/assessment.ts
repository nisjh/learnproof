import { items, factor, roots } from "./curriculum";
import { polynomial, verify } from "./math";
import type { DiagnosticItem } from "./types";
export type QuestionParameters = { id: string; a: number; b: number };
export type AssessmentConfig = {
  variant: "core" | "transfer" | "custom";
  questions?: QuestionParameters[];
};
export const authoringDefaults: QuestionParameters[] = [
  { id: "ds", a: -4, b: 3 },
  { id: "dz", a: 4, b: 3 },
  { id: "ps1", a: -5, b: 3 },
  { id: "ps2", a: -5, b: 2 },
  { id: "pz1", a: 5, b: 2 },
  { id: "is1", a: 6, b: -2 },
  { id: "is2", a: -6, b: 1 },
  { id: "iz2", a: 6, b: 2 },
  { id: "ms1", a: -7, b: 2 },
  { id: "ms2", a: -8, b: 3 },
  { id: "mz1", a: 7, b: 4 },
];
const expression = (a: number, b: number) =>
  `(x${a < 0 ? "" : "+"}${a})(x${b < 0 ? "" : "+"}${b})`;
/** Teachers author supported mathematics structurally; answer keys are derived, never trusted from a client. */
export function buildAssessment(
  input: unknown = { variant: "core" },
): DiagnosticItem[] {
  const config = input as AssessmentConfig;
  if (!config || !["core", "transfer", "custom"].includes(config.variant))
    throw Error("Choose a supported question set.");
  let parameters = authoringDefaults.map((p) => ({ ...p }));
  if (config.variant === "transfer")
    parameters = parameters.map((p) => ({
      ...p,
      a: p.a + (p.a < 0 ? -3 : 3),
      b: p.b + (p.b < 0 ? -1 : 1),
    }));
  if (config.variant === "custom") {
    if (
      !Array.isArray(config.questions) ||
      config.questions.length !== parameters.length ||
      new Set(config.questions.map((q) => q.id)).size !== parameters.length
    )
      throw Error("Provide each supported question exactly once.");
    parameters = config.questions.map((q) => {
      if (!authoringDefaults.some((p) => p.id === q.id))
        throw Error("Unknown authoring slot.");
      return { id: q.id, a: q.a, b: q.b };
    });
  }
  const bank: DiagnosticItem[] = items.map((q) => ({
    ...q,
    options: q.options ? [...q.options] : undefined,
    hints: [...q.hints],
  }));
  for (const p of parameters) {
    if (
      ![p.a, p.b].every(
        (n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= 20,
      )
    )
      throw Error("Use nonzero whole-number constants from −20 to 20.");
    const index = bank.findIndex((q) => q.id === p.id),
      old = bank[index];
    if (old.kind === "roots") {
      if (p.a < 1 || p.b < 1)
        throw Error("Root-equation parameters must both be positive.");
      bank[index] = roots(old.id, old.phase, p.a, p.b);
    } else {
      if (p.a * p.b >= 0 || p.a + p.b === 0)
        throw Error(
          "Choose opposite signs and a nonzero sum so factor-sign evidence can be distinguished.",
        );
      const generated = factor(old.id, old.phase, p.a, p.b);
      bank[index] =
        old.kind === "polynomial"
          ? {
              ...generated,
              kind: "polynomial",
              prompt: `Expand ${expression(p.a, p.b)}. Explain how the two constants determine the middle coefficient.`,
              answer: `x^2${p.a + p.b < 0 ? "" : "+"}${p.a + p.b}x${p.a * p.b < 0 ? "" : "+"}${p.a * p.b}`,
              hints:
                old.phase === "practice"
                  ? [
                      "Multiply each term in the first factor by each term in the second.",
                      `The constants add to ${p.a + p.b} and multiply to ${p.a * p.b}.`,
                      "Combine the cross terms and check the constant term.",
                    ]
                  : [],
            }
          : generated;
    }
    bank[index].sourceRef =
      `Teacher-selected ${config.variant} factoring assessment · structured question ${p.id} · v2`;
  }
  // Core preserves previously reviewed wording. Every newly published assessment still gets its own immutable snapshot.
  const result =
    config.variant === "core" ? items.map((q) => ({ ...q })) : bank;
  const signature = (q: DiagnosticItem) =>
    q.kind === "roots" && q.roots
      ? JSON.stringify([q.roots[0] * q.roots[1], -q.roots[0] - q.roots[1], 1])
      : ["factor", "polynomial"].includes(q.kind)
        ? JSON.stringify(polynomial(q.answer).coefficients.map(Number))
        : null;
  for (const q of result) {
    if (verify(q, q.answer).status !== "correct")
      throw Error("The generated question could not be verified.");
    if (
      q.phase === "mastery" &&
      signature(q) &&
      result.some(
        (other) => other.id !== q.id && signature(other) === signature(q),
      )
    )
      throw Error(
        `Reassessment ${q.id} repeats another equation. Choose unfamiliar constants.`,
      );
  }
  return result;
}
export function assessmentItems(session: {
  questions: string;
}): DiagnosticItem[] {
  const bank = JSON.parse(session.questions);
  // Existing adaptive assessments published before snapshots used the original reviewed set.
  return Array.isArray(bank) &&
    bank.length === items.length &&
    bank.every((q) => items.some((t) => t.id === q.id) && q.phase)
    ? bank
    : items;
}
