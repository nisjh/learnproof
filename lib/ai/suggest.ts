import { authoringDefaults, buildAssessment } from "../pilot/assessment";
import {
  aiEnabled,
  cleanText,
  completeChat,
  parseJsonObject,
  type AiConfig,
  type AiMessage,
} from "./provider";

type Param = { id: string; a: number; b: number };
export type SuggestInput = { objective: string; current: Param[] };
export type SuggestResult = {
  questions: Param[];
  rationale: string;
  source: "ai" | "fallback";
  model?: string;
};

const ROOT_IDS = new Set(["dz", "pz1", "iz2", "mz1"]);
const SLOT_IDS = authoringDefaults.map((p) => p.id);
const SLOT_SET = new Set(SLOT_IDS);

const slotGuide = [
  "ds, ps1, ps2, is1, is2, ms1, ms2: integers from -20 to 20, both nonzero, with a*b < 0 and a+b != 0 (factor/expansion items).",
  "dz, pz1, iz2, mz1: whole numbers from 1 to 20 (zero-product equation items; roots are a and -b).",
  "ms1, ms2 and mz1 are unseen reassessment items. Their equation signatures (sum/product) must differ from every other slot and from each other.",
];

const copy = (params: Param[]): Param[] =>
  params.map((p) => ({ id: p.id, a: p.a, b: p.b }));
const same = (a: Param[], b: Param[]) =>
  JSON.stringify(copy(a)) === JSON.stringify(copy(b));

function domainValid(id: string, a: number, b: number) {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
  if (a === 0 || b === 0 || Math.abs(a) > 20 || Math.abs(b) > 20) return false;
  if (ROOT_IDS.has(id)) return a >= 1 && b >= 1;
  return a * b < 0 && a + b !== 0;
}

function buildValid(candidate: Param[]): Param[] | null {
  try {
    buildAssessment({ variant: "custom", questions: candidate });
    return copy(candidate);
  } catch {
    return null;
  }
}

/** Returns a complete, validated parameter set in canonical slot order, or null. */
export function normalizeParameters(value: unknown): Param[] | null {
  if (!value || typeof value !== "object") return null;
  const found = new Map<string, Param>();
  const add = (id: unknown, a: unknown, b: unknown) => {
    if (typeof id !== "string" || !SLOT_SET.has(id) || found.has(id))
      return false;
    if (typeof a !== "number" || typeof b !== "number") return false;
    if (!domainValid(id, a, b)) return false;
    found.set(id, { id, a, b });
    return true;
  };
  if (Array.isArray(value)) {
    if (value.length !== SLOT_IDS.length) return null;
    for (const item of value) {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      if (!add(row.id, row.a, row.b)) return null;
    }
  } else {
    const record = value as Record<string, unknown>;
    if (Object.keys(record).length !== SLOT_IDS.length) return null;
    for (const id of SLOT_IDS) {
      const item = record[id];
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      if (!add(id, row.a, row.b)) return null;
    }
  }
  if (found.size !== SLOT_IDS.length) return null;
  return buildValid(
    SLOT_IDS.map((id) => {
      const p = found.get(id)!;
      return { id, a: p.a, b: p.b };
    }),
  );
}

export function fallbackSuggestion(input: SuggestInput): Param[] {
  const current = normalizeParameters(input.current) ?? copy(authoringDefaults);
  const seedText = input.objective + "|" + JSON.stringify(current);
  let state = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    state ^= seedText.charCodeAt(i);
    state = Math.imul(state, 16777619) >>> 0;
  }
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const randInt = (lo: number, hi: number) =>
    lo + Math.floor(next() * (hi - lo + 1));
  const factorPair = (): [number, number] => {
    for (let tries = 0; tries < 100; tries++) {
      const a = randInt(-20, 20);
      const b = randInt(-20, 20);
      if (a !== 0 && b !== 0 && a * b < 0 && a + b !== 0) return [a, b];
    }
    return [-4, 3];
  };
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate: Param[] = SLOT_IDS.map((id) => {
      if (ROOT_IDS.has(id))
        return { id, a: randInt(1, 20), b: randInt(1, 20) };
      const [a, b] = factorPair();
      return { id, a, b };
    });
    if (same(candidate, current)) continue;
    const valid = buildValid(candidate);
    if (valid) return valid;
  }
  // Deterministic guarantee: vary one non-mastery slot until the full set validates.
  for (let a = -20; a <= 20; a++) {
    for (let b = -20; b <= 20; b++) {
      if (!domainValid("ds", a, b)) continue;
      if (current[0].a === a && current[0].b === b) continue;
      const candidate = copy(current);
      candidate[0] = { id: "ds", a, b };
      const valid = buildValid(candidate);
      if (valid) return valid;
    }
  }
  return copy(authoringDefaults);
}

/** Provider input is limited to the teacher-written objective and current parameters. */
export function suggestMessages(input: SuggestInput): AiMessage[] {
  const system = [
    "You are a mathematics assessment authoring assistant for secondary-school quadratic algebra.",
    "Create fresh constants for a fixed template set. Reply with JSON only: {\"questions\":[{\"id\":\"ds\",\"a\":-9,\"b\":2}],\"rationale\":\"one sentence at most 35 words\"}.",
    "Include every slot exactly once, in this order: " + SLOT_IDS.join(", ") + ".",
    ...slotGuide,
    "Do not reuse the current parameter set, do not write explanations or answers, and do not mention being an AI.",
  ].join(" ");
  const user = [
    `Learning objective: ${input.objective}`,
    `Current parameters: ${JSON.stringify(input.current)}`,
    "Return one validated alternative parameter set and a brief rationale for the teacher.",
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export async function generateSuggestions(
  config: AiConfig | undefined,
  input: SuggestInput,
): Promise<SuggestResult> {
  const current =
    normalizeParameters(input.current) ?? copy(authoringDefaults);
  const fallback = (): SuggestResult => ({
    questions: fallbackSuggestion({ objective: input.objective, current }),
    rationale:
      "Fresh constants generated offline from the supported templates; preview and review every question before publishing.",
    source: "fallback",
  });
  if (!aiEnabled(config)) return fallback();
  const result = await completeChat(
    config,
    suggestMessages({ objective: input.objective, current }),
    { maxTokens: 700, temperature: 0.4 },
  );
  if (!result.ok || !result.text) return fallback();
  const parsed = parseJsonObject(result.text);
  if (!parsed || !Array.isArray(parsed.questions)) return fallback();
  const candidate = normalizeParameters(parsed.questions);
  if (!candidate || same(candidate, current)) return fallback();
  const rationale =
    cleanText(parsed.rationale, 300) ||
    "Fresh constants suggested for teacher review; preview every question before publishing.";
  return {
    questions: candidate,
    rationale,
    source: "ai",
    model: result.model,
  };
}
