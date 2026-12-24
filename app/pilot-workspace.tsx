"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { Field } from "./ui";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
type Api = (action: string, fields?: R, refresh?: boolean) => Promise<R>;
const questionNames: Record<string, string> = {
  ds: "Initial factorization",
  dz: "Initial equation",
  ps1: "Factor-sign probe 1",
  ps2: "Factor-sign probe 2",
  pz1: "Zero-product probe",
  is1: "Expansion practice",
  is2: "Factor-sign practice",
  iz2: "Equation practice",
  ms1: "Factor-sign reassessment",
  ms2: "Expansion reassessment",
  mz1: "Equation reassessment",
};
const names: Record<string, string> = {
  FACTOR_SIGN_ERROR: "Factor signs",
  ZERO_PRODUCT_MISUNDERSTANDING: "Zero-product reasoning",
};
const download = (
  content: string,
  name: string,
  type = "text/csv;charset=utf-8",
) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const formData = (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const date = (n: number) => new Date(n).toLocaleString();
export function PilotWorkspace({
  data,
  view,
  api,
  select,
  openStudent,
  legacy,
  settings,
}: {
  data: R;
  view: string;
  api: Api;
  select: (id: string) => Promise<void>;
  openStudent: (id: string) => Promise<void>;
  legacy: () => void;
  settings: () => void;
}) {
  const [state, setState] = useState<R | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [material, setMaterial] = useState<R | null>(null),
    [objective, setObjective] = useState(
      "Factor monic quadratics, connect sums and products to coefficients, apply the zero-product property and verify roots by substitution.",
    ),
    [mapping, setMapping] = useState<string[]>([]),
    [materialId, setMaterialId] = useState(""),
    [cohort, setCohort] = useState(""),
    [outcomes, setOutcomes] = useState<R | null>(null),
    [includeSynthetic, setIncludeSynthetic] = useState(false),
    [variant, setVariant] = useState("core"),
    [parameters, setParameters] = useState<R[]>([]),
    [preview, setPreview] = useState<R | null>(null),
    [reviewed, setReviewed] = useState(false),
    [learnerOffset, setLearnerOffset] = useState(0),
    [insights, setInsights] = useState<R | null>(null);
  const selected =
    data.selected?.workflow === "adaptive" ? data.selected.id : undefined;
  const refresh = async () =>
    setState(
      await api(
        "pilot-state",
        { sessionId: selected, learnerLimit: 100, learnerOffset },
        false,
      ),
    );
  const loadPilot = useEffectEvent(() =>
    api(
      "pilot-state",
      { sessionId: selected, learnerLimit: 100, learnerOffset },
      false,
    ),
  );
  useEffect(() => {
    let live = true;
    loadPilot()
      .then((r) => {
        if (live) {
          setState(r);
          setParameters((previous) =>
            previous.length ? previous : r.authoringDefaults,
          );
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [view, selected, learnerOffset]);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await f();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const upload = async (file: File) => {
    if (file.size > 256 * 1024)
      throw Error("Choose a PDF no larger than 256 KiB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    const r = await fetch("/api/material", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "pilot-material-upload",
        name: file.name,
        base64: btoa(binary),
      }),
    });
    const m = (await r.json()) as R;
    if (!r.ok) throw Error(m.error);
    setMaterial(m);
    setMapping(m.suggestedConcepts);
    setNotice(
      "PDF saved privately. Review the extracted text and objectives before approving.",
    );
  };
  const materialPanel = (
    <section className="card">
      <h2>Learning Materials</h2>
      <p>
        PDF only, up to 256 KiB. Stored privately for your account; files expire
        after 90 days. PDFs are extracted locally and never sent to an AI
        service. Optional coaching hints, study plans and class insights use
        curriculum text, aggregate counts or summary statuses only; learner
        names, aliases, answers, reasoning and reflections are never sent.
      </p>
      <Field label="Upload lesson PDF">
        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void run(() => upload(file));
            e.target.value = "";
          }}
        />
      </Field>
      {material && (
        <div className="pilot-review">
          <h3>Review {material.name}</h3>
          <p role="status">
            Extraction:{" "}
            {material.extractionStatus ?? material.extraction_status}.{" "}
            {material.notice ??
              "Review the original source; extraction may be incomplete."}
          </p>
          <details>
            <summary>Extracted text (suggestion)</summary>
            <pre className="pilot-text">
              {material.text ??
                material.extracted ??
                "No extractable text. Enter the objective manually below."}
            </pre>
          </details>
          <Field label="Lesson objectives (editable)">
            <textarea
              value={objective}
              maxLength={500}
              onChange={(e) => setObjective(e.target.value)}
            />
          </Field>
          <fieldset>
            <legend>Approve supported concept mappings</legend>
            {state?.concepts.map((c: R) => (
              <label className="check" key={c.id}>
                <input
                  type="checkbox"
                  checked={mapping.includes(c.id)}
                  onChange={(e) =>
                    setMapping((v) =>
                      e.target.checked
                        ? [...v, c.id]
                        : v.filter((x) => x !== c.id),
                    )
                  }
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          <p className="fine">
            Unsupported objectives are not covered by this pilot. Anything
            beyond these four concepts requires separate teacher-led assessment;
            keyword suggestions are not validated content.
          </p>
          <button
            className="button"
            disabled={busy || !mapping.length}
            onClick={() =>
              run(async () => {
                await api(
                  "pilot-material-review",
                  { materialId: material.id, objective, concepts: mapping },
                  false,
                );
                setMaterialId(material.id);
                setMaterial(null);
                setNotice("Material objective and concepts approved.");
              })
            }
          >
            Approve material and objectives
          </button>
        </div>
      )}
      {state?.materials.map((m: R) => (
        <div className="pilot-material" key={m.id}>
          <strong>{m.name}</strong>
          <span>
            {m.approved ? "Reviewed" : "Needs review"} ·{" "}
            {Math.ceil(m.size / 1024)} KiB
          </span>
          <button
            className="text-button"
            onClick={() => {
              setMaterial(m);
              setMapping(JSON.parse(m.concepts));
              setObjective(m.objective ?? objective);
            }}
          >
            Review
          </button>
          <button
            className="text-button"
            onClick={() =>
              run(async () => {
                const r = await fetch("/api/material", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "pilot-material-download",
                    materialId: m.id,
                  }),
                });
                const b = (await r.json()) as R;
                if (!r.ok) throw Error(b.error);
                const bytes = Uint8Array.from(atob(b.base64), (c) =>
                  c.charCodeAt(0),
                );
                const url = URL.createObjectURL(
                  new Blob([bytes], { type: "application/octet-stream" }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = b.name;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              })
            }
          >
            Download original
          </button>
          <button
            className="text-button"
            onClick={() =>
              run(async () => {
                await api("pilot-material-delete", { materialId: m.id }, false);
                if (materialId === m.id) setMaterialId("");
                setNotice("Material deleted from active storage.");
              })
            }
          >
            Delete PDF
          </button>
        </div>
      ))}
    </section>
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">FACTORING & QUADRATICS</div>
          <h1>
            {view === "materials"
              ? "Learning materials"
              : view === "evidence"
                ? "Learning evidence"
                : view === "pilot"
                  ? "Pilot / Demo"
                  : "Assignments"}
          </h1>
          <p>
            Observed answers → confirmatory probes → targeted practice → unseen
            reassessment.
          </p>
        </div>
        <button className="button secondary" onClick={settings}>
          Account & legacy tools
        </button>
      </div>
      {!!data.user.synthetic && (
        <p className="alert success">
          SYNTHETIC DEMO · isolated records, not research findings.
        </p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert success">
          {notice}
        </p>
      )}
      {!state ? (
        <p>Loading classroom workspace…</p>
      ) : (
        <>
          {(view === "assignments" || view === "pilot") &&
            data.user.role === "teacher" && (
              <>
                <section className="card">
                  <h2>Create a factoring assignment</h2>
                  <p>
                    Start with a class. Add a PDF below if useful, review
                    objectives and the authored item set, then approve.
                  </p>
                  {!data.classes.length && (
                    <p>Create a class in Classes first.</p>
                  )}
                  <form
                    onSubmit={(e) => {
                      const f = formData(e);
                      void run(async () => {
                        if (!reviewed || !preview)
                          throw Error("Review and approve the item set first.");
                        const r = await api(
                          "pilot-assignment",
                          {
                            ...f,
                            objective,
                            materialId: materialId || null,
                            concepts: state.concepts.map((c: R) => c.id),
                            reviewed: true,
                            itemConfig: {
                              variant,
                              ...(variant === "custom"
                                ? { questions: parameters }
                                : {}),
                            },
                            reviewHash: preview.reviewHash,
                            synthetic: f.synthetic === "on",
                          },
                          true,
                        );
                        await select(r.id);
                        setLearnerOffset(0);
                        setInsights(null);
                        setNotice(
                          "Assessment published. Students can join your class and open it from My Learning.",
                        );
                      });
                    }}
                  >
                    <Field label="Class">
                      <select name="classId" required>
                        <option value="">Choose class</option>
                        {data.classes.map((c: R) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Assignment title">
                      <input
                        name="name"
                        required
                        maxLength={100}
                        defaultValue="Factoring: from evidence to understanding"
                      />
                    </Field>
                    <Field label="Learning objective">
                      <textarea
                        value={objective}
                        onChange={(e) => setObjective(e.target.value)}
                        maxLength={500}
                        required
                      />
                    </Field>
                    <Field label="Reviewed learning material">
                      <select
                        value={materialId}
                        onChange={(e) => setMaterialId(e.target.value)}
                      >
                        <option value="">
                          No PDF — manually entered objective
                        </option>
                        {state.materials
                          .filter((m: R) => m.approved)
                          .map((m: R) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <details>
                      <summary>Required concepts and prerequisites</summary>
                      <ol>
                        {state.concepts.map((c: R) => (
                          <li key={c.id}>
                            <strong>{c.label}</strong>: {c.objective}
                            <p className="fine">
                              Prerequisites:{" "}
                              {c.prerequisites.join(", ") || "None"}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </details>
                    <Field label="Reassessment conditions">
                      <select name="mode">
                        <option value="unsupervised">
                          Unsupervised self-check (no claim of verified
                          independence)
                        </option>
                        <option value="supervised">
                          Teacher-supervised (teacher must enforce conditions)
                        </option>
                      </select>
                    </Field>
                    <Field label="Question set">
                      <select
                        value={variant}
                        onChange={(e) => {
                          setVariant(e.target.value);
                          setPreview(null);
                          setReviewed(false);
                        }}
                      >
                        <option value="core">
                          Core factoring and quadratic equations
                        </option>
                        <option value="transfer">
                          Transfer set with different coefficients
                        </option>
                        <option value="custom">
                          Author supported questions
                        </option>
                      </select>
                    </Field>
                    {variant === "custom" && (
                      <fieldset>
                        <legend>Author factor and equation questions</legend>
                        <p>
                          Choose the constants in each supported question. Exact
                          answers, explanations and probes are calculated for
                          your review. Factor/expansion questions need opposite
                          signs and a nonzero sum. Equation parameters are
                          positive in (x − a)(x + b) = 0. Constants range from
                          −20 to 20.
                        </p>
                        {parameters.map((p: R) => (
                          <div className="two-fields" key={p.id}>
                            <Field
                              label={`${questionNames[p.id]}: first constant`}
                            >
                              <input
                                type="number"
                                min={-20}
                                max={20}
                                required
                                value={p.a}
                                onChange={(e) => {
                                  setParameters((v) =>
                                    v.map((q) =>
                                      q.id === p.id
                                        ? { ...q, a: Number(e.target.value) }
                                        : q,
                                    ),
                                  );
                                  setPreview(null);
                                  setReviewed(false);
                                }}
                              />
                            </Field>
                            <Field
                              label={`${questionNames[p.id]}: second constant`}
                            >
                              <input
                                type="number"
                                min={-20}
                                max={20}
                                required
                                value={p.b}
                                onChange={(e) => {
                                  setParameters((v) =>
                                    v.map((q) =>
                                      q.id === p.id
                                        ? { ...q, b: Number(e.target.value) }
                                        : q,
                                    ),
                                  );
                                  setPreview(null);
                                  setReviewed(false);
                                }}
                              />
                            </Field>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="button secondary"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const r = await api(
                                "pilot-ai-suggest",
                                { objective, current: parameters },
                                false,
                              );
                              setParameters(r.questions);
                              setPreview(null);
                              setReviewed(false);
                              setNotice(
                                `${r.source === "ai" ? "AI-suggested" : "Offline fallback"} constants loaded${r.cached ? " (cached)" : ""}. Preview and review every question before publishing.`,
                              );
                            })
                          }
                        >
                          AI-suggest fresh constants
                        </button>
                        <p className="fine">
                          Sends only the learning objective above and the current
                          constants. Learner names, aliases, answers, reasoning
                          and reflections are never sent. Suggestions are
                          validated server-side and fall back to offline
                          generation when AI is unavailable or invalid.
                        </p>
                      </fieldset>
                    )}
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          setPreview(
                            await api(
                              "pilot-assessment-preview",
                              {
                                itemConfig: {
                                  variant,
                                  ...(variant === "custom"
                                    ? { questions: parameters }
                                    : {}),
                                },
                              },
                              false,
                            ),
                          );
                          setReviewed(false);
                          setNotice(
                            "Questions generated and checked. Review the complete set before publishing.",
                          );
                        })
                      }
                    >
                      Preview questions for approval
                    </button>
                    <p>
                      Published assessments keep their exact question set. Later
                      selections will not change existing student work.
                    </p>
                    <details open={!!preview}>
                      <summary>
                        Review all diagnostic, probe, practice and reassessment
                        items
                      </summary>
                      {(preview?.questions ?? []).map((q: R) => (
                        <article className="pilot-item-review" key={q.id}>
                          <strong>
                            {q.phase} · {q.concept}
                          </strong>
                          <p>{q.prompt}</p>
                          {q.options && <p>{q.options.join(" / ")}</p>}
                          <p>Expected: {q.answer}</p>
                          <p>{q.explanation}</p>
                          <small>
                            Source: {q.sourceRef}
                            {materialId ? " + teacher-approved lesson PDF" : ""}
                            . Numeric/polynomial answers are checked exactly;
                            unsupported notation requires manual review.
                          </small>
                        </article>
                      ))}
                    </details>
                    <label className="check">
                      <input
                        type="checkbox"
                        name="reviewed"
                        required
                        checked={reviewed}
                        disabled={!preview}
                        onChange={(e) => setReviewed(e.target.checked)}
                      />
                      I reviewed the objectives, questions, expected answers and
                      classroom suitability.
                    </label>
                    <label className="check">
                      <input type="checkbox" name="synthetic" />
                      This assessment contains only synthetic validation
                      learners (excluded from research exports by default).
                    </label>
                    <button
                      className="button"
                      disabled={
                        busy || !data.classes.length || !preview || !reviewed
                      }
                    >
                      Publish assessment
                    </button>
                  </form>
                  <button className="text-button" onClick={legacy}>
                    Create a legacy Quick / Independent / Full Cycle check
                  </button>
                </section>
                {materialPanel}
              </>
            )}
          {view === "materials" &&
            data.user.role === "teacher" &&
            materialPanel}
          {(view === "evidence" ||
            view === "pilot" ||
            view === "assignments") && (
            <section className="card">
              <h2>Select an assessment</h2>
              {data.sessions
                .filter((s: R) => s.check_type === "pilot")
                .map((s: R) => (
                  <button
                    className={
                      "check-row " + (selected === s.id ? "selected" : "")
                    }
                    key={s.id}
                    onClick={() => {
                      setLearnerOffset(0);
                      setInsights(null);
                      run(() => select(s.id));
                    }}
                  >
                    <strong>{s.name}</strong>
                    <span>
                      {s.class_name} ·{" "}
                      {s.synthetic ? "SYNTHETIC" : "Classroom records"}
                    </span>
                  </button>
                ))}
              {!data.sessions.some((s: R) => s.check_type === "pilot") && (
                <p>No factoring assessments yet. Create one in Assignments.</p>
              )}
            </section>
          )}
          {state.evidence &&
            (view === "evidence" ||
              view === "pilot" ||
              view === "assignments") && (
              <section className="card">
                <h2>{state.evidence.session.name}</h2>
                <p>
                  {state.evidence.session.mode === "supervised"
                    ? "Teacher-declared supervised reassessment"
                    : "Unsupervised reassessment — no technological proof of independent work"}
                  .
                </p>
                {!!data.user.synthetic &&
                  state.evidence.learners.length === 0 && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(
                            "pilot-fixtures",
                            { sessionId: selected },
                            true,
                          );
                          setNotice(
                            "Two synthetic learners completed the same engine with different response evidence. Compare their traces below.",
                          );
                        })
                      }
                    >
                      Create two synthetic learner traces
                    </button>
                  )}
                <p>
                  {
                    state.evidence.learners.filter(
                      (r: R) => r.decision.kind === "teacher_review",
                    ).length
                  }{" "}
                  learners on this page need teacher review. Completion is not
                  mastery; see each reassessment criterion.
                </p>
                <p>
                  Showing{" "}
                  {state.evidence.learners.length
                    ? (state.evidence.offset ?? learnerOffset) + 1
                    : 0}
                  –
                  {state.evidence.learners.length
                    ? (state.evidence.offset ?? learnerOffset) +
                      state.evidence.learners.length
                    : 0}{" "}
                  of{" "}
                  {state.evidence.totalLearners ??
                    state.evidence.learners.length}{" "}
                  learners (100 per page).
                </p>
                <div className="wizard-actions">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || learnerOffset <= 0}
                    onClick={() =>
                      setLearnerOffset(Math.max(0, learnerOffset - 100))
                    }
                  >
                    Previous learners
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || !state.evidence.hasMore}
                    onClick={() => setLearnerOffset(learnerOffset + 100)}
                  >
                    Next learners
                  </button>
                </div>
                <div className="pilot-overview">
                  <h3>Class evidence overview (this page)</h3>
                  {Object.entries(names).map(([id, label]) => (
                    <p key={id}>
                      {label}:{" "}
                      {
                        state.evidence.learners.filter(
                          (l: R) =>
                            l.decision.hypotheses.some(
                              (h: R) => h.id === id && h.status === "supported",
                            ) &&
                            l.reviews
                              .filter((r: R) => r.misconception === id)
                              .at(-1)?.action !== "reject",
                        ).length
                      }{" "}
                      supported hypotheses;{" "}
                      {
                        state.evidence.learners.filter((l: R) =>
                          l.decision.hypotheses.some(
                            (h: R) =>
                              h.id === id &&
                              [
                                "possible",
                                "insufficient_evidence",
                                "conflicting_evidence",
                              ].includes(h.status),
                          ),
                        ).length
                      }{" "}
                      with unresolved evidence.
                    </p>
                  ))}
                  <p>
                    {
                      state.evidence.learners.filter((l: R) =>
                        l.decision.mastery.every(
                          (m: R) => m.status === "criterion_met",
                        ),
                      ).length
                    }{" "}
                    learners met their assigned reassessment criteria. These
                    observations do not establish lasting learning.
                  </p>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={includeSynthetic}
                      onChange={(e) => setIncludeSynthetic(e.target.checked)}
                    />
                    Include SYNTHETIC records in the evidence export
                  </label>
                  <button
                    className="button secondary"
                    onClick={() =>
                      run(async () => {
                        const r = await api(
                          "pilot-evidence-export",
                          { sessionId: selected, includeSynthetic },
                          false,
                        );
                        download(r.csv, "learnproof-response-evidence.csv");
                        setNotice(
                          r.excludedSynthetic
                            ? "Synthetic evidence excluded; headers only."
                            : "Response evidence exported. Review free-text answers before external sharing.",
                        );
                      })
                    }
                  >
                    Export response evidence
                  </button>
                  <p className="fine">
                    Class-room aggregates below summarize the full assessment;
                    the counts above reflect only the learners shown on this
                    page. Generating insights sends aggregate counts only.
                  </p>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || !state.evidence.session}
                    onClick={() =>
                      run(async () => {
                        setInsights(
                          await api(
                            "pilot-ai-insights",
                            { sessionId: selected },
                            false,
                          ),
                        );
                      })
                    }
                  >
                    {insights
                      ? "Refresh AI class insights"
                      : "Generate AI class insights"}
                  </button>
                  {insights && (
                    <div>
                      <h4>{insights.insights.headline}</h4>
                      <strong>Findings</strong>
                      <ul>
                        {insights.insights.findings.map(
                          (finding: string, i: number) => (
                            <li key={i}>{finding}</li>
                          ),
                        )}
                      </ul>
                      <strong>Next steps</strong>
                      <ul>
                        {insights.insights.nextSteps.map(
                          (step: string, i: number) => (
                            <li key={i}>{step}</li>
                          ),
                        )}
                      </ul>
                      <p className="fine">{insights.insights.caveat}</p>
                      <p className="fine">
                        Source:{" "}
                        {insights.source === "ai"
                          ? "AI-assisted"
                          : "offline fallback"}
                        {insights.cached ? " (cached)" : ""}. No learner names,
                        aliases, answers, reasoning or reflections are sent.
                      </p>
                    </div>
                  )}
                </div>
                <div className="pilot-comparison">
                  {state.evidence.learners.map((learner: R) => {
                    const firstPractice = learner.decisionHistory.find((d: R) =>
                      state.templates.some(
                        (q: R) => q.id === d.item_id && q.phase === "practice",
                      ),
                    );
                    return (
                      <article className="pilot-learner" key={learner.id}>
                        <h3>
                          {learner.code}
                          {state.evidence.session.synthetic
                            ? " · SYNTHETIC"
                            : ""}
                        </h3>
                        <p>
                          Initial diagnostic:{" "}
                          <strong>
                            {learner.diagnosticScore == null
                              ? "Incomplete / manual review"
                              : learner.diagnosticScore + "%"}
                          </strong>
                        </p>
                        <p>
                          <strong>First practice:</strong>{" "}
                          {firstPractice?.item_id ?? "Not assigned yet"}
                        </p>
                        <p>{firstPractice?.decision.reason}</p>
                        <div className="table-scroll">
                          <table>
                            <caption>
                              Accuracy and confidence over the learning sequence
                            </caption>
                            <thead>
                              <tr>
                                <th>Stage</th>
                                <th>Correct / graded</th>
                                <th>Mean confidence</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                "diagnostic",
                                "probe",
                                "practice",
                                "mastery",
                              ].map((phase) => {
                                const aa = learner.attempts.filter((a: R) =>
                                  state.templates.some(
                                    (q: R) =>
                                      q.id === a.itemId && q.phase === phase,
                                  ),
                                );
                                const graded = aa.filter(
                                  (a: R) =>
                                    a.verification.status !== "manual_review",
                                );
                                const confidence = aa.filter(
                                  (a: R) => a.confidence != null,
                                );
                                return (
                                  <tr key={phase}>
                                    <td>
                                      {phase === "mastery"
                                        ? "Reassessment"
                                        : phase}
                                    </td>
                                    <td>
                                      {graded.length
                                        ? `${graded.filter((a: R) => a.verification.status === "correct").length} / ${graded.length}`
                                        : "Not observed"}
                                    </td>
                                    <td>
                                      {confidence.length
                                        ? Math.round(
                                            confidence.reduce(
                                              (sum: number, a: R) =>
                                                sum + a.confidence,
                                              0,
                                            ) / confidence.length,
                                          ) + "%"
                                        : "Missing"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <h4>Recommended next action</h4>
                        {learner.reviews.length > 0 && (
                          <p>
                            <strong>Latest teacher review:</strong>{" "}
                            {learner.reviews.at(-1).action} —{" "}
                            {learner.reviews.at(-1).reason}
                          </p>
                        )}
                        <p>{learner.decision.reason}</p>
                        <p className="fine">{learner.decision.uncertainty}</p>
                        {learner.decision.hypotheses.map((h: R) => (
                          <details key={h.id}>
                            <summary>
                              {names[h.id]} · {h.status.replaceAll("_", " ")}
                            </summary>
                            <p>{h.explanation}</p>
                            <p>
                              Evidence strength: {h.strength}. This is separate
                              from learner confidence.
                            </p>
                            <ul>
                              {h.evidence.map((e: R) => (
                                <li key={e.attemptId}>
                                  {e.itemId}: {e.observation} ({e.direction})
                                </li>
                              ))}
                            </ul>
                            <p>
                              Other explanations: {h.alternatives.join("; ")}.
                            </p>
                            {data.user.role === "teacher" && (
                              <form
                                onSubmit={(e) => {
                                  const f = formData(e);
                                  void run(async () => {
                                    await api(
                                      "pilot-override",
                                      {
                                        runId: learner.id,
                                        misconception: h.id,
                                        ...f,
                                      },
                                      false,
                                    );
                                    setNotice(
                                      "Teacher review saved in the audit history.",
                                    );
                                  });
                                }}
                              >
                                <Field label={"Review " + names[h.id]}>
                                  <select name="reviewAction">
                                    <option value="approve">
                                      Approve instructional hypothesis
                                    </option>
                                    <option value="reject">
                                      Reject / mark unsupported
                                    </option>
                                    <option value="override">
                                      Override: use this intervention after
                                      teacher review
                                    </option>
                                  </select>
                                </Field>
                                <Field label="Observed reason for review">
                                  <textarea
                                    name="reason"
                                    required
                                    maxLength={500}
                                  />
                                </Field>
                                <button
                                  className="button secondary"
                                  disabled={busy}
                                >
                                  Save teacher review
                                </button>
                              </form>
                            )}
                          </details>
                        ))}
                        <details>
                          <summary>
                            Answer → evidence → probe → intervention →
                            reassessment trace
                          </summary>
                          {learner.decisionHistory.map((d: R) => (
                            <div className="pilot-trace" key={d.id}>
                              <strong>{d.item_id ?? d.decision.kind}</strong>
                              <p>{d.decision.reason}</p>
                              <small>{date(d.created)}</small>
                            </div>
                          ))}
                          {learner.attempts.map((a: R) => (
                            <div className="pilot-trace" key={a.id}>
                              <p>{a.item?.prompt}</p>
                              <strong>
                                {a.itemId} · {a.verification.status}
                              </strong>
                              <p>
                                Answer: {a.answer} · Confidence before feedback:{" "}
                                {a.confidence == null
                                  ? "missing"
                                  : a.confidence + "%"}
                              </p>
                              <p>{a.verification.reason}</p>
                              <p>
                                Reasoning: {a.reasoning ?? "Not provided"}.
                                Hints: {a.hintCount}. Elapsed:{" "}
                                {a.elapsedMs == null
                                  ? "missing"
                                  : Math.round(a.elapsedMs / 1000) +
                                    " s (includes idle time)"}
                                .
                              </p>
                            </div>
                          ))}
                          {learner.events.map((e: R) => (
                            <div key={e.id} className="pilot-trace">
                              <strong>
                                {e.kind} · {e.item_id}
                              </strong>
                              <p>{JSON.stringify(e.data)}</p>
                            </div>
                          ))}
                        </details>
                        <details>
                          <summary>
                            Reassessment and teacher observations
                          </summary>
                          {learner.decision.mastery.map((m: R) => (
                            <p key={m.concept}>
                              {m.concept}: {m.correct}/{m.required} · {m.status}
                              . {m.caveat}
                            </p>
                          ))}
                          {learner.reviews.length ? (
                            learner.reviews.map((r: R) => (
                              <p key={r.id}>
                                {r.action} · {names[r.misconception]} ·{" "}
                                {r.reason} · {date(r.created)}
                              </p>
                            ))
                          ) : (
                            <p>No teacher override has been recorded.</p>
                          )}
                        </details>
                        {!!data.user.synthetic && (
                          <button
                            className="button secondary"
                            onClick={() =>
                              run(() => openStudent(learner.participant_id))
                            }
                          >
                            Open as {learner.code}
                          </button>
                        )}
                        <details>
                          <summary>
                            Delete this learner&apos;s pilot evidence
                          </summary>
                          <form
                            onSubmit={(e) => {
                              const f = formData(e);
                              void run(() =>
                                api(
                                  "pilot-delete-run",
                                  { runId: learner.id, confirm: f.confirm },
                                  false,
                                ),
                              );
                            }}
                          >
                            <Field label="Type DELETE">
                              <input name="confirm" required pattern="DELETE" />
                            </Field>
                            <button
                              className="button secondary"
                              disabled={busy}
                            >
                              Delete pilot evidence
                            </button>
                          </form>
                        </details>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          {view === "pilot" && (
            <>
              <section className="card">
                <h2>Guided pilot walkthrough</h2>
                <ol>
                  <li>
                    Create a class and factoring assignment; upload a PDF and
                    approve its objective mapping.
                  </li>
                  <li>
                    Review the authored items and assign. For this synthetic
                    demo, create the two learner traces.
                  </li>
                  <li>
                    Compare equal diagnostic scores and different confirmatory
                    evidence / first-priority practice.
                  </li>
                  <li>
                    Inspect unseen reassessment, review or reject a hypothesis,
                    then export labeled evaluation data.
                  </li>
                </ol>
                <p>
                  For a hands-on student journey, share a class join code and
                  use a new pseudonymous learning name in a separate browser.
                  The engine uses responses, never learner names, to choose a
                  path.
                </p>
              </section>
              <section className="card">
                <h2>Independent pilot evaluation</h2>
                <p>
                  Compare LearnProof adaptive practice with Google Forms plus
                  conventional teacher feedback. Enter externally scored
                  assessments; internal practice scores are never imported
                  automatically.
                </p>
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    void run(async () => {
                      const r = await api(
                        "pilot-cohort-create",
                        { ...f, synthetic: f.synthetic === "on" },
                        false,
                      );
                      setCohort(r.id);
                      setNotice("Evaluation cohort created.");
                    });
                  }}
                >
                  <label className="check">
                    <input type="checkbox" name="synthetic" />
                    Synthetic validation cohort
                  </label>
                  <Field label="Cohort name">
                    <input name="name" maxLength={100} required />
                  </Field>
                  <button className="button secondary" disabled={busy}>
                    Create evaluation cohort
                  </button>
                </form>
                <Field label="Evaluation cohort">
                  <select
                    value={cohort}
                    onChange={(e) => {
                      setCohort(e.target.value);
                      setOutcomes(null);
                    }}
                  >
                    <option value="">Choose cohort</option>
                    {state.cohorts.map((c: R) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.synthetic ? " · SYNTHETIC" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                {cohort && (
                  <>
                    <form
                      onSubmit={(e) => {
                        const f = formData(e);
                        void run(async () => {
                          const r = await api(
                            "pilot-evaluation-import",
                            { cohortId: cohort, csv: f.csv },
                            false,
                          );
                          setOutcomes(
                            await api(
                              "pilot-evaluation-list",
                              { cohortId: cohort },
                              false,
                            ),
                          );
                          setNotice(
                            `${r.imported} external assessment records saved.`,
                          );
                        });
                      }}
                    >
                      <Field label="Independent outcome CSV">
                        <textarea
                          name="csv"
                          className="pilot-csv"
                          required
                          placeholder={
                            "participant_id,condition,baseline,post,delayed,independent,source,assessment_date\nP001,learnproof_adaptive,40,70,,true,Teacher-scored parallel form,2026-11-05"
                          }
                        />
                      </Field>
                      <p className="fine">
                        Use pseudonymous study codes only. Blank score =
                        missing. Independent is a teacher attestation, not
                        software validation. Google Forms participants need no
                        LearnProof account.
                      </p>
                      <button className="button secondary" disabled={busy}>
                        Import independent outcomes
                      </button>
                    </form>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={includeSynthetic}
                        onChange={(e) => setIncludeSynthetic(e.target.checked)}
                      />
                      Explicitly include SYNTHETIC demo data in this export
                    </label>
                    <div className="wizard-actions">
                      <button
                        className="button secondary"
                        onClick={() =>
                          run(async () => {
                            const r = await api(
                              "pilot-evaluation-export",
                              { cohortId: cohort, includeSynthetic },
                              false,
                            );
                            download(r.csv, "learnproof-evaluation.csv");
                            setNotice(
                              r.excludedSynthetic
                                ? "Synthetic rows excluded; this export contains headers only."
                                : "Evaluation CSV exported.",
                            );
                          })
                        }
                      >
                        Export evaluation CSV
                      </button>
                      <button
                        className="button secondary"
                        onClick={() =>
                          run(async () =>
                            download(
                              (await api("pilot-dictionary", {}, false)).csv,
                              "learnproof-data-dictionary.csv",
                            ),
                          )
                        }
                      >
                        Export data dictionary
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          run(async () =>
                            setOutcomes(
                              await api(
                                "pilot-evaluation-list",
                                { cohortId: cohort },
                                false,
                              ),
                            ),
                          )
                        }
                      >
                        View saved outcomes
                      </button>
                    </div>
                    {outcomes && (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Study code</th>
                              <th>Condition</th>
                              <th>Baseline</th>
                              <th>Post</th>
                              <th>Delayed</th>
                              <th>Independent</th>
                            </tr>
                          </thead>
                          <tbody>
                            {outcomes.rows.map((r: R) => (
                              <tr key={r.id}>
                                <td>{r.alias}</td>
                                <td>{r.condition}</td>
                                <td>{r.baseline ?? "Missing"}</td>
                                <td>{r.post ?? "Missing"}</td>
                                <td>{r.delayed ?? "Missing"}</td>
                                <td>
                                  {r.independent ? "Attested" : "Not attested"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <details>
                      <summary>Researcher access and cohort deletion</summary>
                      <form
                        onSubmit={(e) => {
                          const f = formData(e);
                          void run(() =>
                            api(
                              "pilot-cohort-grant",
                              { cohortId: cohort, ...f },
                              false,
                            ),
                          );
                        }}
                      >
                        <Field label="Researcher email or username">
                          <input name="username" required />
                        </Field>
                        <button className="button secondary">
                          Grant scoped research access
                        </button>
                      </form>
                      <form
                        onSubmit={(e) => {
                          const f = formData(e);
                          void run(async () => {
                            await api(
                              "pilot-cohort-delete",
                              { cohortId: cohort, ...f },
                              false,
                            );
                            setCohort("");
                            setOutcomes(null);
                          });
                        }}
                      >
                        <Field label="Type DELETE to remove cohort outcomes">
                          <input name="confirm" pattern="DELETE" required />
                        </Field>
                        <button className="button secondary">
                          Delete cohort
                        </button>
                      </form>
                    </details>
                  </>
                )}
              </section>
              {data.user.role === "teacher" && (
                <section className="card">
                  <h2>Teacher walkthrough feedback</h2>
                  <form
                    onSubmit={(e) => {
                      const form = e.currentTarget,
                        f = formData(e);
                      void run(async () => {
                        await api(
                          "pilot-walkthrough-save",
                          {
                            ...f,
                            completed: f.completed === "yes",
                            externalConsent: f.consent === "on",
                            durationMs: f.seconds
                              ? Number(f.seconds) * 1000
                              : null,
                          },
                          false,
                        );
                        form.reset();
                        setNotice("Walkthrough feedback saved.");
                      });
                    }}
                  >
                    <Field label="Task attempted">
                      <input name="task" required maxLength={150} />
                    </Field>
                    <Field label="Task completed?">
                      <select name="completed">
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </Field>
                    <Field label="Approximate seconds (optional)">
                      <input name="seconds" type="number" min={0} max={86400} />
                    </Field>
                    <Field label="Error or confusion (optional)">
                      <input name="confusion" maxLength={1000} />
                    </Field>
                    <Field label="Teacher comment (no personal information)">
                      <textarea name="comment" maxLength={1000} />
                    </Field>
                    <Field label="Suggested improvement">
                      <textarea name="suggestion" maxLength={1000} />
                    </Field>
                    <label className="check">
                      <input name="consent" type="checkbox" />I consent to
                      external use of these anonymized comments.
                    </label>
                    <button className="button secondary" disabled={busy}>
                      Save walkthrough feedback
                    </button>
                    <p className="fine">
                      Version {state.version} and submission date are recorded
                      automatically.
                    </p>
                  </form>
                  <button
                    className="text-button"
                    onClick={() =>
                      run(async () =>
                        download(
                          (await api("pilot-walkthrough-export", {}, false))
                            .csv,
                          "teacher-walkthrough-private.csv",
                        ),
                      )
                    }
                  >
                    Export my private walkthrough report
                  </button>
                  <button
                    className="text-button"
                    onClick={() =>
                      run(async () =>
                        download(
                          (
                            await api(
                              "pilot-walkthrough-export",
                              { external: true },
                              false,
                            )
                          ).csv,
                          "teacher-walkthrough-consented.csv",
                        ),
                      )
                    }
                  >
                    Export only externally consented comments
                  </button>
                </section>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
