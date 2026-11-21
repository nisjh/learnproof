import { bank, conceptList, numberValue, type Question } from "./content";
/** Validates supported structure and score keys, not educational validity. Teacher review remains required. */
export function validateQuestions(input: unknown, type: string): Question[] {
  if (!Array.isArray(input) || input.length > 30)
    throw Error("Choose up to ten questions per assessment stage.");
  const stages =
    type === "quick"
      ? ["baseline"]
      : type === "independent"
        ? ["immediate"]
        : ["baseline", "immediate", "delayed"];
  const ids = new Set<string>();
  const qs = input.map((v): Question => {
    if (!v || typeof v !== "object") throw Error("Invalid question.");
    const text = (key: string, max: number) => {
      if (typeof v[key] !== "string" || !v[key].trim() || v[key].length > max)
        throw Error(`Complete the question ${key}.`);
      return v[key].trim();
    };
    const id = text("id", 80),
      stage = text("stage", 20),
      kind = v.kind;
    if (
      ids.has(id) ||
      !stages.includes(stage) ||
      !["number", "roots", "choice"].includes(kind)
    )
      throw Error("Invalid or duplicate question.");
    ids.add(id);
    const answer = text("answer", 200);
    const concept = text("concept", 100);
    const options =
      kind === "choice" && Array.isArray(v.options)
        ? v.options.map((o: unknown) => (typeof o === "string" ? o.trim() : ""))
        : undefined;
    if (
      kind === "choice" &&
      (!options ||
        options.length < 2 ||
        options.length > 6 ||
        options.some(
          (o: string) => !o || o.length > 200 || !/^[A-F][.) ]/.test(o),
        ) ||
        new Set(options.map((o: string) => o[0])).size !== options.length ||
        new Set(options).size !== options.length ||
        !options.some((o: string) => o[0] === answer))
    )
      throw Error("Choice answers must match one of 2–6 distinct options.");
    if (kind === "number" && numberValue(answer) === null)
      throw Error("Enter a finite numeric answer.");
    if (
      kind === "roots" &&
      (answer.split(",").length > 2 ||
        answer.split(",").some((r: string) => numberValue(r) === null))
    )
      throw Error("Enter one or two numeric roots, separated by a comma.");
    const patterns: Record<string, string> = {};
    if (v.teacherAuthored === true && v.patterns && typeof v.patterns === "object") {
      for (const [wrongAnswer, label] of Object.entries(v.patterns)) {
        if (!label) continue;
        if (kind !== "choice" || !options?.some((o: string) => o[0] === wrongAnswer) || wrongAnswer === answer || typeof label !== "string" || !label.trim() || label.length > 100)
          throw Error("Map a misconception label only to an incorrect multiple-choice option.");
        patterns[wrongAnswer] = label.trim();
      }
    }
    const retentionTargets = v.retentionTargets === undefined ? undefined : v.retentionTargets;
    if (retentionTargets !== undefined && (stage !== "delayed" || !Array.isArray(retentionTargets) || retentionTargets.length > 20 || retentionTargets.some((x: unknown) => typeof x !== "string" || !x.trim() || x.length > 100)))
      throw Error("Choose valid retention evidence labels.");
    return {
      id,
      stage,
      kind,
      answer,
      options,
      concept,
      prompt: text("prompt", 1000),
      objective: text("objective", 500),
      explanation: text("explanation", 1500),
      difficulty: Math.max(1, Math.min(3, Number(v.difficulty) || 1)),
      patterns,
      teacherAuthored: v.teacherAuthored === true,
      ...(retentionTargets !== undefined ? { retentionTargets: [...new Set<string>(retentionTargets)] } : {}),
      followUp: [],
      formats:
        kind === "roots"
          ? "Comma-separated roots"
          : "Exact numeric or choice answer",
      validation: "Teacher-reviewed; deterministic answer comparison",
    };
  });
  for (const stage of stages)
    if (
      !qs.some((q) => q.stage === stage) ||
      qs.filter((q) => q.stage === stage).length > 10
    )
      throw Error("Choose 1–10 questions for each required stage.");
  if (type === "full") {
    const baseline = qs.filter((q) => q.stage === "baseline");
    for (const stage of ["immediate", "delayed"]) {
      const form = qs.filter((q) => q.stage === stage);
      if (
        baseline.some((q) => !form.some((x) => x.concept === q.concept)) ||
        form.some((q) => !baseline.some((x) => x.concept === q.concept))
      )
        throw Error("Use the same concepts across all three stages.");
    }
    if (
      new Set(qs.map((q) => q.prompt.toLowerCase().replace(/\s/g, ""))).size !==
      qs.length
    )
      throw Error(
        "Use different questions across the three assessment stages.",
      );
    if (qs.some((q) => q.teacherAuthored || q.retentionTargets !== undefined)) {
      const labels = new Set(qs.filter((q) => q.stage === "immediate").flatMap((q) => Object.values(q.patterns)));
      const delayed = qs.filter((q) => q.stage === "delayed");
      const shared = delayed.filter((q) => !q.retentionTargets?.length);
      if (baseline.some((q) => !shared.some((x) => x.concept === q.concept)))
        throw Error("Include a shared retention question for every concept, including learners with uncertain or no mapped evidence.");
      if (delayed.some((q) => q.retentionTargets?.some((label) => !labels.has(label))))
        throw Error("Retention targets must match a misconception label mapped in Verification.");
      if ([...labels].some((label) => !delayed.some((q) => q.retentionTargets?.includes(label))))
        throw Error("Write a separate retention question for each mapped Verification misconception.");
    }
  }
  // Existing quadratic drafts keep their original practice bank. New authoring
  // reuses already-completed Verification items, never unseen delayed items.
  const legacy = qs.every((q) => !q.teacherAuthored && conceptList.includes(q.concept));
  const practice = legacy ? bank.filter((q) => q.stage === "practice") :
    qs.filter((q) => q.stage === "immediate").map((q) => ({ ...q, id: `practice-${q.id}`, stage: "practice", patterns: {}, retentionTargets: undefined }));
  return [...qs, ...practice];
}
