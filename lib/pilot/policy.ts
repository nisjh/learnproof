import {
  concepts,
  interventions,
  itemById,
  items,
  misconceptions,
} from "./curriculum";
import { diagnose } from "./diagnosis";
import type {
  AdaptationDecision,
  Attempt,
  MasteryCheck,
  TeacherReview,
} from "./types";
export const POLICY_VERSION = "pilot-2027.1";
export function decide(
  attempts: Attempt[],
  reviews: TeacherReview[] = [],
): AdaptationDecision {
  const hypotheses = diagnose(attempts),
    seen = new Set(attempts.map((a) => a.itemId));
  const mastery: MasteryCheck[] = concepts
    .filter((c) => ["FACTOR_SIGNS", "ZERO_PRODUCT"].includes(c.id))
    .map((c) => {
      const qs = items.filter(
        (q) =>
          q.phase === "mastery" &&
          (c.id === "FACTOR_SIGNS"
            ? q.target === "FACTOR_SIGN_ERROR"
            : q.target === "ZERO_PRODUCT_MISUNDERSTANDING"),
      );
      const as = attempts.filter((a) => qs.some((q) => q.id === a.itemId));
      const correct = as.filter(
        (a) => a.verification.status === "correct" && a.hintCount === 0,
      ).length;
      return {
        concept: c.id,
        itemIds: qs.map((q) => q.id),
        correct,
        required: qs.length,
        status: !as.length
          ? "not_checked"
          : correct === qs.length
            ? "criterion_met"
            : "needs_review",
        caveat:
          "Observed on these items only; unsupervised completion does not prove independence.",
      };
    });
  const base = {
    hypotheses,
    mastery,
    uncertainty:
      "Alternative explanations and unobserved reasoning remain possible. No psychological traits are inferred.",
  };
  const choose = (
    itemId: string,
    reason: string,
    teacherReview?: TeacherReview,
  ): AdaptationDecision => ({
    ...base,
    kind: "item",
    itemId,
    reason,
    teacherReview,
  });
  if (attempts.length >= 16)
    return {
      ...base,
      kind: "teacher_review",
      reason: "Attempt cap reached. Stop and review with a teacher.",
    };
  const diagnostic = items.find(
    (q) => q.phase === "diagnostic" && !seen.has(q.id),
  );
  if (diagnostic)
    return choose(
      diagnostic.id,
      "Collect initial evidence and cover the required curriculum objectives.",
    );
  if (
    attempts.some(
      (a) =>
        itemById(a.itemId).phase === "diagnostic" &&
        !itemById(a.itemId).target &&
        a.verification.status === "manual_review",
    )
  )
    return {
      ...base,
      kind: "teacher_review",
      reason:
        "An initial curriculum response could not be verified. Ask a teacher to review the notation before continuing.",
    };
  const relevant = hypotheses.map((h) => ({
    h,
    review: reviews.filter((r) => r.misconception === h.id).at(-1),
  }));
  for (const { h, review } of relevant) {
    if (review) continue;
    if (
      ["possible", "insufficient_evidence", "conflicting_evidence"].includes(
        h.status,
      )
    ) {
      const probe = misconceptions
        .find((m) => m.id === h.id)!
        .probes.find((id) => !seen.has(id));
      if (probe)
        return choose(
          probe,
          `Discriminate ${h.id} from slips or alternative explanations: ${h.explanation}`,
        );
      return {
        ...base,
        kind: "teacher_review",
        reason:
          "Probes did not resolve uncertainty. A teacher should review before assigning a diagnosis.",
      };
    }
  }
  const supported = relevant.filter(({ h, review }) =>
    review ? review.action !== "reject" : h.status === "supported",
  );
  const ordered = [
    ...supported.map(({ h }) =>
      interventions.find((i) => i.misconception === h.id)!,
    ),
    ...interventions,
  ].filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i);
  for (const intervention of ordered) {
    const review = reviews
      .filter((r) => r.misconception === intervention.misconception)
      .at(-1);
    const practice = intervention.itemIds.find((id) => !seen.has(id));
    if (practice)
      return choose(
        practice,
        supported.some((x) => x.h.id === intervention.misconception)
          ? `${intervention.recommendation} ${intervention.explanation}`
          : "Cover required curriculum objectives without asserting a misconception. " +
              intervention.explanation,
        review,
      );
  }
  const reassessment = ordered
    .flatMap((i) =>
      items.filter(
        (q) => q.phase === "mastery" && q.target === i.misconception,
      ),
    )
    .find((q) => !seen.has(q.id));
  if (reassessment)
    return choose(
      reassessment.id,
      "Reassess with a different item without hints; practice completion alone is not mastery.",
    );
  return {
    ...base,
    kind: mastery.every((m) => m.status === "criterion_met")
      ? "complete"
      : "teacher_review",
    reason: mastery.every((m) => m.status === "criterion_met")
      ? "Reassessment criteria met on both pathways. Stop practice and retain the stated evidence conditions."
      : "Reassessment criteria not met. Stop the loop and request a teacher-led explanation.",
  };
}
