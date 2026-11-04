import type {
  Concept,
  DiagnosticItem,
  Intervention,
  Misconception,
} from "./types";
export const concepts: Concept[] = [
  {
    id: "FACTOR_COEFFICIENTS",
    label: "Factors and coefficients",
    prerequisites: [],
    objective:
      "Connect the sum and product of factor constants to b and c in x² + bx + c.",
  },
  {
    id: "FACTOR_SIGNS",
    label: "Factor signs and expansion",
    prerequisites: ["FACTOR_COEFFICIENTS"],
    objective: "Choose factor signs and check a factorization by expansion.",
  },
  {
    id: "ZERO_PRODUCT",
    label: "Zero-product reasoning",
    prerequisites: ["FACTOR_SIGNS"],
    objective: "Set each factor equal to zero when the product is zero.",
  },
  {
    id: "ROOT_SUBSTITUTION",
    label: "Check roots by substitution",
    prerequisites: ["ZERO_PRODUCT"],
    objective: "Verify each proposed root in the original quadratic equation.",
  },
];
export const misconceptions: Misconception[] = [
  {
    id: "FACTOR_SIGN_ERROR",
    description:
      "Possible confusion between factor signs and the middle coefficient.",
    patterns: [
      "Expanded answer has the opposite middle coefficient but the same leading and constant coefficients.",
    ],
    probes: ["ps1", "ps2"],
    alternatives: [
      "Transcription slip",
      "Reading the middle coefficient incorrectly",
      "A single arithmetic error",
    ],
    interventions: ["sign-verification"],
    exit: "Two different factor-sign/expansion reassessments correct without hints; retain assessment conditions.",
  },
  {
    id: "ZERO_PRODUCT_MISUNDERSTANDING",
    description:
      "Possible misunderstanding of why at least one factor must be zero.",
    patterns: [
      "Returns the product magnitude as a root instead of solving each factor.",
      "Selects the statement that both factors must be zero simultaneously.",
    ],
    probes: ["pz1", "pz2"],
    alternatives: [
      "Misread request to expand rather than solve",
      "Incomplete solution-set notation",
      "A single arithmetic error",
    ],
    interventions: ["zero-product-reasoning"],
    exit: "Two different zero-product/substitution reassessments correct without hints; retain assessment conditions.",
  },
];
export const factor = (
  id: string,
  phase: DiagnosticItem["phase"],
  a: number,
  b: number,
): DiagnosticItem => {
  const mid = a + b,
    c = a * b,
    poly = `x^2${mid < 0 ? "" : "+"}${mid}x${c < 0 ? "" : "+"}${c}`;
  return {
    id,
    phase,
    concept: "FACTOR_SIGNS",
    target: "FACTOR_SIGN_ERROR",
    kind: "factor",
    prompt: `Factor ${poly}. Write a product of two linear factors.`,
    answer: `(x${a < 0 ? "" : "+"}${a})(x${b < 0 ? "" : "+"}${b})`,
    coefficients: [c, mid, 1],
    explanation: `The constants must add to ${mid} and multiply to ${c}. Expanding (x ${a < 0 ? "−" : "+"} ${Math.abs(a)})(x ${b < 0 ? "−" : "+"} ${Math.abs(b)}) gives the original polynomial.`,
    hints: [
      `Find constants whose product is ${c}.`,
      `Their sum must be ${mid}; check both sign choices.`,
      `Expand the candidate factors and compare the coefficient of x.`,
    ],
    sourceRef: "LearnProof reviewed monic quadratic template v1",
  };
};
export const roots = (
  id: string,
  phase: DiagnosticItem["phase"],
  a: number,
  b: number,
): DiagnosticItem => ({
  id,
  phase,
  concept: "ZERO_PRODUCT",
  target: "ZERO_PRODUCT_MISUNDERSTANDING",
  kind: "roots",
  prompt: `Solve (x − ${a})(x + ${b}) = 0. Give every distinct solution.`,
  answer: `${a},-${b}`,
  roots: [a, -b],
  patternAnswer: String(a * b),
  explanation: `At least one factor must be zero: x − ${a} = 0 or x + ${b} = 0. Thus x = ${a} or x = −${b}. Substitute each separately to check.`,
  hints: [
    "A zero product requires at least one zero factor.",
    "Set the first factor to zero, then the second.",
    "Substitute each proposed root into both factors.",
  ],
  sourceRef: "LearnProof reviewed zero-product template v1",
});
export const items: DiagnosticItem[] = [
  factor("ds", "diagnostic", -4, 3),
  roots("dz", "diagnostic", 4, 3),
  {
    id: "dc",
    phase: "diagnostic",
    concept: "FACTOR_COEFFICIENTS",
    kind: "number",
    prompt: "In (x + 3)(x + 4) = x² + bx + 12, what is b?",
    answer: "7",
    explanation: "The cross terms are 3x and 4x, so b = 3 + 4 = 7.",
    hints: [],
    sourceRef: "LearnProof curriculum coverage v1",
  },
  {
    id: "dr",
    phase: "diagnostic",
    concept: "ROOT_SUBSTITUTION",
    kind: "choice",
    prompt: "Why does x = 4 satisfy (x − 4)(x + 3) = 0?",
    answer: "A",
    options: [
      "A The first factor is zero, so the product is zero.",
      "B Both factors equal zero.",
      "C The factors add to zero.",
    ],
    explanation: "At x = 4 the factors are 0 and 7; their product is zero.",
    hints: [],
    sourceRef: "LearnProof curriculum coverage v1",
  },
  factor("ps1", "probe", -5, 3),
  factor("ps2", "probe", -5, 2),
  roots("pz1", "probe", 5, 2),
  {
    id: "pz2",
    phase: "probe",
    concept: "ZERO_PRODUCT",
    target: "ZERO_PRODUCT_MISUNDERSTANDING",
    kind: "choice",
    prompt: "If AB = 0, which condition is necessary?",
    answer: "A",
    patternAnswer: "B",
    options: [
      "A At least one of A or B is zero.",
      "B Both A and B must be zero.",
      "C A and B must add to zero.",
    ],
    explanation: "At least one zero factor is enough. For example 0 × 7 = 0.",
    hints: [],
    sourceRef: "LearnProof confirmatory probe v1",
  },
  {
    id: "is1",
    phase: "practice",
    concept: "FACTOR_SIGNS",
    target: "FACTOR_SIGN_ERROR",
    kind: "polynomial",
    prompt:
      "Expand (x + 6)(x − 2). Compare its middle coefficient with x² − 4x − 12.",
    answer: "x^2+4x-12",
    explanation:
      "The constants sum to +4 and multiply to −12. Matching the constant alone does not establish equivalence; the requested −4x has the opposite sign.",
    hints: [
      "Multiply each term in the first factor by each term in the second.",
      "The two cross terms are −2x and +6x.",
      "Combine the cross terms before comparing the middle coefficient.",
    ],
    sourceRef: "LearnProof sign-verification intervention v1",
  },
  factor("is2", "practice", -6, 1),
  {
    id: "iz1",
    phase: "practice",
    concept: "ZERO_PRODUCT",
    target: "ZERO_PRODUCT_MISUNDERSTANDING",
    kind: "choice",
    prompt: "Which example shows why both factors do not need to be zero?",
    answer: "A",
    options: ["A 0 × 8 = 0", "B 3 × 4 = 12", "C 2 + (−2) = 0"],
    explanation:
      "0 × 8 = 0 even though 8 is not zero. Solve each factor equal to zero separately.",
    hints: [
      "Look for a product, not a sum.",
      "Only one of the factors needs to be zero.",
      "Check which example has product zero and a nonzero factor.",
    ],
    sourceRef: "LearnProof zero-product intervention v1",
  },
  roots("iz2", "practice", 6, 2),
  factor("ms1", "mastery", -7, 2),
  {
    id: "ms2",
    phase: "mastery",
    concept: "FACTOR_SIGNS",
    target: "FACTOR_SIGN_ERROR",
    kind: "polynomial",
    prompt: "Expand (x − 8)(x + 3).",
    answer: "x^2-5x-24",
    explanation: "The cross terms sum to −5x and the constant is −24.",
    hints: [],
    sourceRef: "LearnProof unseen reassessment v1",
  },
  roots("mz1", "mastery", 7, 4),
  {
    id: "mz2",
    phase: "mastery",
    concept: "ROOT_SUBSTITUTION",
    target: "ZERO_PRODUCT_MISUNDERSTANDING",
    kind: "choice",
    prompt: "Which statement correctly checks x = −5 in (x − 9)(x + 5) = 0?",
    answer: "A",
    options: [
      "A The factors are −14 and 0; their product is 0.",
      "B Both factors are 0.",
      "C The factors are multiplied to obtain the root 45.",
    ],
    explanation:
      "At x = −5, the second factor is zero and the product is zero.",
    hints: [],
    sourceRef: "LearnProof unseen reassessment v1",
  },
];
export const interventions: Intervention[] = [
  {
    id: "sign-verification",
    misconception: "FACTOR_SIGN_ERROR",
    explanation:
      "Expand the candidate factors, match their sum to the middle coefficient and their product to the constant, then explain the signs.",
    itemIds: ["is1", "is2"],
    recommendation:
      "Assign factor-sign verification practice; ask the learner to compare both coefficients.",
  },
  {
    id: "zero-product-reasoning",
    misconception: "ZERO_PRODUCT_MISUNDERSTANDING",
    explanation:
      "Start with a numerical zero product, solve each factor equal to zero, and check each root by substitution.",
    itemIds: ["iz1", "iz2"],
    recommendation:
      "Revisit zero-product reasoning; ask which factor becomes zero for each root.",
  },
];
export const itemById = (id: string, bank: DiagnosticItem[] = items) => bank.find((q) => q.id === id)!;
export const publicItem = (q: DiagnosticItem) => ({
  id: q.id,
  phase: q.phase,
  concept: q.concept,
  prompt: q.prompt,
  kind: q.kind,
  options: q.options,
  sourceRef: q.sourceRef,
  hintCount: q.phase === "practice" ? q.hints.length : 0,
});
