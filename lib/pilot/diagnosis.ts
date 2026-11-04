import { items, misconceptions } from "./curriculum";
import { rootSet } from "./math";
import type {
  Attempt,
  DiagnosticItem,
  MisconceptionEvidence,
  MisconceptionHypothesis,
} from "./types";
/** One independent response per distinct diagnostic/probe; revisions and assisted practice do not reinforce labels. */
export function diagnose(
  attempts: Attempt[],
  bank: DiagnosticItem[] = items,
): MisconceptionHypothesis[] {
  const itemById = (id: string) => bank.find((q) => q.id === id)!;
  return misconceptions.map((m) => {
    const evidence: MisconceptionEvidence[] = [];
    for (const a of attempts) {
      const item = itemById(a.itemId);
      if (
        !item ||
        !["diagnostic", "probe"].includes(item.phase) ||
        item.target !== m.id
      )
        continue;
      let direction: MisconceptionEvidence["direction"] = "unclassified",
        observation = a.verification.reason;
      if (a.verification.status === "correct") {
        direction = "contradicts";
        observation = "Correct independent response on a related item.";
      } else if (a.verification.status === "incorrect") {
        if (m.id === "FACTOR_SIGN_ERROR" && item.coefficients) {
          const [c, b, l] = item.coefficients,
            p = a.verification.coefficients;
          if (
            p &&
            p[0] === String(c) &&
            p[1] === String(-b) &&
            p[2] === String(l)
          ) {
            direction = "supports";
            observation = `The submitted factors expand to coefficients [${p.join(", ")}], preserving the constant but reversing the middle coefficient (${b}).`;
          }
        }
        if (m.id === "ZERO_PRODUCT_MISUNDERSTANDING" && item.patternAnswer) {
          let matches = false;
          try {
            matches =
              item.kind === "choice"
                ? a.answer.trim().toUpperCase() === item.patternAnswer
                : JSON.stringify(rootSet(a.answer)) ===
                  JSON.stringify(rootSet(item.patternAnswer));
          } catch {}
          if (matches) {
            direction = "supports";
            observation =
              item.kind === "choice"
                ? "Selected that both factors must be zero simultaneously."
                : "Returned the product magnitude instead of the two factor-zero solutions.";
          }
        }
      }
      evidence.push({
        itemId: item.id,
        attemptId: a.id,
        misconception: m.id,
        direction,
        observation,
        phase: item.phase,
      });
    }
    const positive = evidence.filter((e) => e.direction === "supports"),
      negative = evidence.filter(
        (e) => e.direction === "contradicts" && e.phase === "probe",
      );
    const unique = new Set(positive.map((e) => e.itemId)).size;
    const status =
      unique && negative.length
        ? "conflicting_evidence"
        : unique >= 2 && positive.some((e) => e.phase === "probe")
          ? "supported"
          : unique
            ? "possible"
            : evidence.some((e) => e.direction === "unclassified")
              ? "insufficient_evidence"
              : "no_identified_misconception";
    return {
      id: m.id,
      status,
      strength:
        status === "supported"
          ? "repeated"
          : status === "conflicting_evidence"
            ? "mixed"
            : unique
              ? "limited"
              : "none",
      evidence,
      explanation:
        status === "supported"
          ? "Repeated pattern on distinct items, including a confirmatory probe, supports an instructional hypothesis—not a permanent label."
          : status === "conflicting_evidence"
            ? "The suspected pattern and correct confirmatory evidence disagree; teacher review is needed."
            : status === "possible"
              ? "One matching error is only a possible explanation; ask a discriminative probe."
              : status === "insufficient_evidence"
                ? "Observed errors do not uniquely support this misconception. Ask a probe or review the response."
                : "No matching misconception pattern was identified in the observed responses.",
      alternatives: m.alternatives,
    };
  });
}
