export type Stage = "baseline" | "immediate" | "delayed";
export type Question = {
  id: string;
  stage: string;
  prompt: string;
  kind: "roots" | "number" | "choice";
  options?: string[];
  answer: string;
  concept: string;
  objective: string;
  difficulty: number;
  explanation: string;
  patterns: Record<string, string>;
  followUp: string[];
  formats: string;
  validation: string;
  teacherAuthored?: boolean;
  retentionTargets?: string[];
};
const concepts = [
  "Factor pairs",
  "Signs and roots",
  "Zero-product rule",
  "Repeated roots",
  "Difference of squares",
  "Leading coefficients",
  "Number of solutions",
  "Completing the square",
  "Transfer to area",
  "Equivalent forms",
];
export const conceptList = concepts;
export const materials: Record<string, string> = {
  "Factor pairs":
    "For x² + bx + c, find two numbers whose sum is b and product is c. Multiply your factors back out to check both conditions.",
  "Signs and roots":
    "A factor x − a is zero at x = a. The root has the opposite sign to the constant written inside its factor.",
  "Zero-product rule":
    "If AB = 0, then A = 0 or B = 0. You cannot apply this rule when the product is a nonzero number.",
  "Repeated roots":
    "A squared linear factor gives one distinct root, with multiplicity two. The graph touches the horizontal axis there.",
  "Difference of squares":
    "a² − b² = (a − b)(a + b). A sum of squares does not factor this way over the real numbers.",
  "Leading coefficients":
    "Keep the leading coefficient when factoring. For (ax + b)(cx + d), the leading coefficient is ac, and the middle coefficient is ad + bc.",
  "Number of solutions":
    "The discriminant is b² − 4ac. Positive gives two distinct real roots, zero one repeated real root, negative no real roots.",
  "Completing the square":
    "x² + 2ax + a² = (x + a)². Add and subtract the same value to preserve an expression.",
  "Transfer to area":
    "Translate the context into an equation, solve it, then reject roots that cannot represent a physical length.",
  "Equivalent forms":
    "Expand a proposed factorization and compare every coefficient. Matching the constant term alone is not enough.",
};
function q(
  stage: string,
  i: number,
  prompt: string,
  answer: string,
  kind: Question["kind"],
  explanation: string,
  patterns: Record<string, string> = {},
  options?: string[],
): Question {
  return {
    id: `${stage}-${String(i + 1).padStart(2, "0")}`,
    stage,
    prompt,
    answer,
    kind,
    explanation,
    patterns,
    options,
    concept: concepts[i % 10],
    objective: `Apply ${concepts[i % 10].toLowerCase()} to quadratic equations`,
    difficulty: [1, 1, 1, 1, 1, 2, 2, 2, 3, 2][i % 10],
    followUp: [`practice-${String((i % 10) + 1).padStart(2, "0")}`],
    formats:
      kind === "roots"
        ? "Comma-separated roots, either order; fractions accepted. Example: -2, 3"
        : kind === "number"
          ? "A number or fraction."
          : "Choose one answer.",
    validation:
      "Generated draft: teacher validation required before formal pilot use",
  };
}
function form(stage: Stage, k: number): Question[] {
  const a = 2 + k,
    b = 3 + k,
    c = 4 + k;
  return [
    q(
      stage,
      0,
      `Solve x² − ${a + b}x + ${a * b} = 0.`,
      `${a},${b}`,
      "roots",
      `(x − ${a})(x − ${b}) = 0, so x = ${a} or ${b}.`,
      { [`${-a},${-b}`]: "Signs and roots" },
    ),
    q(
      stage,
      1,
      `Solve (x + ${a})(x − ${c}) = 0.`,
      `${-a},${c}`,
      "roots",
      `Set each factor to zero: x = −${a} or ${c}.`,
      { [`${a},${-c}`]: "Signs and roots", [`${a},${c}`]: "Signs and roots" },
    ),
    q(
      stage,
      2,
      `If (x − ${b})(x + ${c}) = 0, which statement must be true?`,
      "A",
      "choice",
      `The zero-product rule means x − ${b} = 0 OR x + ${c} = 0.`,
      {
        B: "Zero-product rule",
        C: "Zero-product rule",
        D: "Zero-product rule",
      },
      [
        `A · x = ${b} or x = −${c}`,
        `B · x = ${b} and x = −${c} simultaneously`,
        "C · x = 0",
        "D · Both factors must equal 1",
      ],
    ),
    q(
      stage,
      3,
      `How many distinct real roots does (x − ${c})² = 0 have?`,
      "1",
      "number",
      `The only distinct root is ${c}; it occurs twice.`,
      { "2": "Repeated roots", "0": "Repeated roots" },
    ),
    q(
      stage,
      4,
      `Solve x² − ${c * c} = 0.`,
      `${-c},${c}`,
      "roots",
      `(x − ${c})(x + ${c}) = 0, giving ±${c}.`,
      { [`${c}`]: "Difference of squares" },
    ),
    q(
      stage,
      5,
      `Solve 2x² + ${2 * a - 1}x − ${a} = 0.`,
      `${-a},0.5`,
      "roots",
      `(2x − 1)(x + ${a}) = 0, so x = 1/2 or −${a}.`,
      { [`${-a},1`]: "Leading coefficients" },
    ),
    q(
      stage,
      6,
      `How many real roots does x² + ${a * a} = 0 have?`,
      "0",
      "number",
      `A real square is nonnegative, so it cannot equal −${a * a}.`,
      { "2": "Number of solutions", "1": "Number of solutions" },
    ),
    q(
      stage,
      7,
      `Fill the blank: x² + ${2 * b}x + ___ = (x + ${b})².`,
      `${b * b}`,
      "number",
      `Half the x coefficient is ${b}; its square is ${b * b}.`,
      {
        [`${b}`]: "Completing the square",
        [`${2 * b}`]: "Completing the square",
      },
    ),
    q(
      stage,
      8,
      `A rectangle has width x cm and length (x + 1) cm. Its area is ${a * (a + 1)} cm². What is its width?`,
      `${a}`,
      "number",
      `x² + x − ${a * (a + 1)} = (x − ${a})(x + ${a + 1}) = 0. Only positive width ${a} is valid.`,
      { [`${-a - 1}`]: "Transfer to area" },
    ),
    q(
      stage,
      9,
      `Which expression equals x² + ${a + b}x + ${a * b}?`,
      "B",
      "choice",
      `Expanding (x + ${a})(x + ${b}) gives the correct middle and constant terms.`,
      { A: "Signs and roots", C: "Equivalent forms", D: "Equivalent forms" },
      [
        `A · (x − ${a})(x − ${b})`,
        `B · (x + ${a})(x + ${b})`,
        `C · (x + 1)(x + ${a * b})`,
        `D · x(x + ${a + b + a * b})`,
      ],
    ),
  ];
}
export const bank: Question[] = [
  ...form("baseline", 0),
  ...form("immediate", 1),
  ...form("delayed", 2),
  ...form("baseline", 3).map((v, i) => ({
    ...v,
    id: `practice-${String(i + 1).padStart(2, "0")}`,
    stage: "practice",
  })),
  ...form("baseline", 4)
    .slice(0, 5)
    .map((v, i) => ({
      ...v,
      id: `practice-${String(i + 11).padStart(2, "0")}`,
      stage: "practice",
    })),
];
export function numberValue(s: string): number | null {
  if (s.length > 80) return null;
  const v = s.trim().replaceAll("−", "-");
  if (
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*\/\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+))?$/.test(
      v,
    )
  )
    return null;
  const [a, b] = v.split("/").map(Number);
  const n = b === undefined ? a : a / b;
  return Number.isFinite(n) ? n : null;
}
function norm(s: string, kind: string): string {
  if (kind === "choice") return s.trim().toUpperCase();
  const bits =
    kind === "roots"
      ? s
          .replace(/[{}]/g, "")
          .replace(/\bx\s*=/gi, "")
          .split(/[,;]|\bor\b/i)
      : [s];
  const values = bits.map(numberValue);
  if (values.some((v) => v === null)) return "!invalid";
  return [...new Set(values as number[])]
    .sort((a, b) => a - b)
    .map((n) => Math.round(n * 1e8) / 1e8)
    .join(",");
}
export function score(question: Question, answer: string) {
  const correct =
    norm(answer, question.kind) === norm(question.answer, question.kind);
  const mapped = Object.entries(question.patterns).find(
    ([pattern]) => norm(pattern, question.kind) === norm(answer, question.kind),
  );
  return {
    correct: correct ? 1 : 0,
    misconception: correct ? null : (mapped?.[1] ?? question.concept),
    classification: correct
      ? "none"
      : mapped
        ? "matched-pattern"
        : "concept-needs-review",
  };
}
export function publicQuestion(q: Question) {
  return {
    id: q.id,
    prompt: q.prompt,
    kind: q.kind,
    options: q.options,
    formats: q.formats,
    concept: q.concept,
  };
}
export function brier(rows: { correct: number; confidence: number }[]) {
  return rows.length
    ? rows.reduce((s, r) => s + (r.confidence / 100 - r.correct) ** 2, 0) /
        rows.length
    : null;
}
export function mean(v: number[]) {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
export function estimate(v: number[]) {
  const avg = mean(v);
  if (avg === null) return { n: 0, mean: null, ci: null };
  if (v.length < 2) return { n: v.length, mean: avg, ci: null };
  const sd = Math.sqrt(
    v.reduce((s, x) => s + (x - avg) ** 2, 0) / (v.length - 1),
  );
  return {
    n: v.length,
    mean: avg,
    ci: [
      avg - (1.96 * sd) / Math.sqrt(v.length),
      avg + (1.96 * sd) / Math.sqrt(v.length),
    ],
  };
}

// Complete-case ordinary least squares: delayed = intercept + baseline + group B.
// This is a descriptive adjustment, not an identification strategy for causality.
export function baselineAdjusted(
  rows: { baseline: number; delayed: number; group: string }[],
) {
  const n = rows.length;
  if (
    n < 4 ||
    !rows.some((r) => r.group === "A") ||
    !rows.some((r) => r.group === "B")
  )
    return {
      n,
      difference: null,
      se: null,
      reason: "At least four paired observations and both groups are needed.",
    };
  const x = rows.map((r) => [1, r.baseline, r.group === "B" ? 1 : 0]);
  const matrix = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 6 }, (_, j) =>
      j < 3 ? x.reduce((s, r) => s + r[i] * r[j], 0) : Number(j - 3 === i),
    ),
  );
  for (let i = 0; i < 3; i++) {
    let pivot = i;
    for (let k = i + 1; k < 3; k++)
      if (Math.abs(matrix[k][i]) > Math.abs(matrix[pivot][i])) pivot = k;
    [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
    const v = matrix[i][i];
    if (Math.abs(v) < 1e-9)
      return {
        n,
        difference: null,
        se: null,
        reason: "Baseline and condition are not separately estimable.",
      };
    matrix[i] = matrix[i].map((vv) => vv / v);
    for (let k = 0; k < 3; k++)
      if (k !== i) {
        const f = matrix[k][i];
        matrix[k] = matrix[k].map((vv, j) => vv - f * matrix[i][j]);
      }
  }
  const inv = matrix.map((r) => r.slice(3)),
    xy = [0, 1, 2].map((i) =>
      rows.reduce((s, r, j) => s + x[j][i] * r.delayed, 0),
    );
  const beta = inv.map((r) => r.reduce((s, v, i) => s + v * xy[i], 0));
  const residual = rows.reduce(
    (s, r, j) =>
      s + (r.delayed - x[j].reduce((v, xx, i) => v + xx * beta[i], 0)) ** 2,
    0,
  );
  return {
    n,
    difference: beta[2],
    se: Math.sqrt(Math.max(0, (residual / (n - 3)) * inv[2][2])),
    reason: null,
  };
}
