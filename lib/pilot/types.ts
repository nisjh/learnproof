export type ConceptId =
  "FACTOR_COEFFICIENTS" | "FACTOR_SIGNS" | "ZERO_PRODUCT" | "ROOT_SUBSTITUTION";
export type MisconceptionId =
  "FACTOR_SIGN_ERROR" | "ZERO_PRODUCT_MISUNDERSTANDING";
export type HypothesisStatus =
  | "supported"
  | "possible"
  | "insufficient_evidence"
  | "conflicting_evidence"
  | "no_identified_misconception";
export interface Concept {
  id: ConceptId;
  label: string;
  prerequisites: ConceptId[];
  objective: string;
}
export interface Misconception {
  id: MisconceptionId;
  description: string;
  patterns: string[];
  probes: string[];
  alternatives: string[];
  interventions: string[];
  exit: string;
}
export type Verification = {
  status: "correct" | "incorrect" | "manual_review";
  reason: string;
  normalized?: string;
  coefficients?: string[];
};
export interface DiagnosticItem {
  id: string;
  phase: "diagnostic" | "probe" | "practice" | "mastery";
  concept: ConceptId;
  target?: MisconceptionId;
  prompt: string;
  kind: "factor" | "polynomial" | "roots" | "number" | "choice";
  answer: string;
  options?: string[];
  explanation: string;
  hints: string[];
  sourceRef: string;
  coefficients?: [number, number, number];
  roots?: number[];
  patternAnswer?: string;
}
export interface Attempt {
  id: string;
  itemId: string;
  answer: string;
  confidence: number | null;
  verification: Verification;
  reasoning: string | null;
  elapsedMs: number | null;
  hintCount: number;
  created: number;
}
export interface MisconceptionEvidence {
  itemId: string;
  attemptId: string;
  misconception: MisconceptionId;
  direction: "supports" | "contradicts" | "unclassified";
  observation: string;
  phase: DiagnosticItem["phase"];
}
export interface MisconceptionHypothesis {
  id: MisconceptionId;
  status: HypothesisStatus;
  strength: "none" | "limited" | "repeated" | "mixed";
  evidence: MisconceptionEvidence[];
  explanation: string;
  alternatives: string[];
}
export interface Intervention {
  id: string;
  misconception?: MisconceptionId;
  explanation: string;
  itemIds: string[];
  recommendation: string;
}
export interface TeacherReview {
  id?: string;
  misconception: MisconceptionId;
  action: "approve" | "reject" | "override";
  reason: string;
  teacherId: string;
  created: number;
}
export interface AdaptationDecision {
  kind: "item" | "complete" | "teacher_review";
  itemId?: string;
  reason: string;
  hypotheses: MisconceptionHypothesis[];
  uncertainty: string;
  teacherReview?: TeacherReview;
  mastery: MasteryCheck[];
}
export interface MasteryCheck {
  concept: ConceptId;
  itemIds: string[];
  correct: number;
  required: number;
  status: "not_checked" | "needs_review" | "criterion_met";
  caveat: string;
}
