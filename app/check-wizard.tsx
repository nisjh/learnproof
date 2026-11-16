"use client";
import { useEffect, useEffectEvent, useState, useRef } from "react";
import { Field, stageName } from "./ui";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
export function CheckWizard({
  data,
  api,
  onAssigned,
  busy,
}: {
  data: R;
  api: (a: string, d?: R, r?: boolean) => Promise<R>;
  onAssigned: (id: string) => Promise<void>;
  busy: boolean;
}) {
  const [step, setStep] = useState(0),
    [started] = useState(Date.now),
    [bank, setBank] = useState<R[]>([]),
    [error, setError] = useState("");
  const [draft, setDraft] = useState<R>({
    classId: data.classes[0]?.id ?? "",
    name: "Quadratics: understanding check",
    objective:
      "Solve quadratic equations and explain the relationship between factors and roots.",
    checkType: "full",
    questions: [],
    mode: "unsupervised",
    delayDays: 7,
    reviewMinutes: 5,
    timeLimit: 20,
    resources:
      "No outside help during checks. Learning resources, including AI, are allowed between checks.",
    due: "",
    reviewed: false,
  });
  const [preview, setPreview] = useState(false),
    [ready, setReady] = useState(false);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  const [savedDraft, setSavedDraft] = useState<R | null>(null);
  const [failedDraft, setFailedDraft] = useState<R | null>(null);
  const draftStatus = !ready ? "Loading draft…" : failedDraft === draft
    ? "Draft not saved. Check your connection before leaving."
    : savedDraft === draft ? "Draft saved to your account." : "Saving draft…";
  const loadTemplates = useEffectEvent(() => api("templates", {}, false));
  useEffect(() => {
    let active = true;
    loadTemplates()
      .then((r) => {
        if (!active) return;
        setBank(r.questions);
        const saved = r.draft;
        if (saved) {
          try {
            setDraft(JSON.parse(saved));
          } catch {
            setError("Saved draft could not be read. Start a new check.");
          }
        } else
          setDraft((d) => ({
            ...d,
            questions: r.questions.filter(
              (q: R) =>
                q.stage !== "practice" && Number(q.id.split("-").pop()) <= 5,
            ),
          }));
        setReady(true);
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      pendingSave.current = pendingSave.current
        .catch(() => {})
        .then(async () => {
          const res = await fetch("/api/action", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "save-check-draft", draft }),
          });
          if (!res.ok) throw Error("Draft could not be saved.");
          setSavedDraft(draft);
        })
        .catch(() => {
          setFailedDraft(draft);
        });
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, ready]);
  const update = (d: R) =>
    setDraft((old) => ({ ...old, ...d, reviewed: false }));
  const stages =
    draft.checkType === "quick"
      ? ["baseline"]
      : draft.checkType === "independent"
        ? ["immediate"]
        : ["baseline", "immediate", "delayed"];
  const questions = draft.questions.filter((q: R) => stages.includes(q.stage));
  const edit = (id: string, field: string, value: string | string[]) =>
    update({
      questions: draft.questions.map((q: R) =>
        q.id === id ? { ...q, [field]: value } : q,
      ),
    });
  const next = () => {
    setError("");
    if (
      step === 0 &&
      (!draft.classId || !draft.name.trim() || !draft.objective.trim())
    ) {
      setError("Choose a class and complete the name and objective.");
      return;
    }
    if (step === 1 && draft.questions.length === 0) {
      setError("Choose questions before continuing.");
      return;
    }
    setStep(step + 1);
  };
  return (
    <div className="wizard">
      <div className="eyebrow">CREATE CHECK · STEP {step + 1} OF 4</div>
      <h2>
        {
          [
            "What do you want students to understand?",
            "Choose and review questions",
            "Choose your learning check",
            "Ready to assign?",
          ][step]
        }
      </h2>
      <ol className="wizard-steps">
        {["Focus", "Questions", "Check type", "Assign"].map((name, i) => (
          <li
            key={name}
            aria-current={i === step ? "step" : undefined}
            className={i === step ? "active" : ""}
          >
            {i + 1}. {name}
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {step === 0 && (
        <>
          <Field label="Class">
            <select
              value={draft.classId}
              onChange={(e) => update({ classId: e.target.value })}
            >
              <option value="">Choose a class</option>
              {data.classes.map((c: R) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Check name">
            <input
              value={draft.name}
              maxLength={100}
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
          <div className="grid-two">
            <Field label="Subject">
              <input value="Mathematics" readOnly />
            </Field>
            <Field label="Topic">
              <input value="Quadratic equations" readOnly />
            </Field>
          </div>
          <Field label="Learning objective">
            <textarea
              value={draft.objective}
              maxLength={500}
              onChange={(e) => update({ objective: e.target.value })}
            />
          </Field>
          <p className="fine">
            This template supports numeric answers, roots and multiple choice.
            Questions use deterministic scoring; teachers review their
            educational suitability.
          </p>
        </>
      )}
      {step === 1 && (
        <>
          <p>
            Review parallel forms for the full cycle. Quick and Independent
            checks use only their relevant form.
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Show answers and editing" : "Preview student questions"}
          </button>
          {["baseline", "immediate", "delayed"].map((stage) => (
            <section key={stage} className="question-group">
              <h3>{stageName[stage]}</h3>
              {draft.questions
                .filter((q: R) => q.stage === stage)
                .map((q: R) => (
                  <details key={q.id} className="question-editor">
                    <summary>
                      {q.concept} · {q.prompt}
                    </summary>
                    {preview ? (
                      <>
                        <p>{q.prompt}</p>
                        {q.options?.map((o: string) => (
                          <p key={o}>○ {o}</p>
                        ))}
                        <p>Answer + confidence (0–100%)</p>
                      </>
                    ) : (
                      <>
                        <Field label="Question">
                          <textarea
                            value={q.prompt}
                            maxLength={1000}
                            onChange={(e) =>
                              edit(q.id, "prompt", e.target.value)
                            }
                          />
                        </Field>
                        <Field label="Concept">
                          <select
                            value={q.concept}
                            onChange={(e) =>
                              edit(q.id, "concept", e.target.value)
                            }
                          >
                            {Array.from(
                              new Set(bank.map((x) => x.concept)),
                            ).map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Answer format">
                          <select
                            value={q.kind}
                            onChange={(e) => edit(q.id, "kind", e.target.value)}
                          >
                            <option value="number">Number</option>
                            <option value="roots">
                              Roots (comma-separated)
                            </option>
                            <option value="choice">Multiple choice</option>
                          </select>
                        </Field>
                        {q.kind === "choice" && (
                          <Field label="Choices (one per line, prefixed A., B., C., …)">
                            <textarea
                              value={(q.options ?? []).join("\n")}
                              onChange={(e) =>
                                edit(
                                  q.id,
                                  "options",
                                  e.target.value.split("\n"),
                                )
                              }
                            />
                          </Field>
                        )}
                        <Field label="Expected answer (choice: letter only)">
                          <input
                            value={q.answer}
                            maxLength={200}
                            onChange={(e) =>
                              edit(q.id, "answer", e.target.value)
                            }
                          />
                        </Field>
                        <Field label="Explanation">
                          <textarea
                            value={q.explanation}
                            maxLength={1500}
                            onChange={(e) =>
                              edit(q.id, "explanation", e.target.value)
                            }
                          />
                        </Field>
                        <p className="fine">
                          Scoring: exact choice, finite numeric comparison, or
                          equivalent unordered roots. Explanation text is
                          feedback, not automatically scored reasoning.
                        </p>
                        <button
                          className="text-button"
                          onClick={() =>
                            update({
                              questions: draft.questions.filter(
                                (x: R) => x.id !== q.id,
                              ),
                            })
                          }
                        >
                          Remove question
                        </button>
                      </>
                    )}
                  </details>
                ))}
              {!preview && (
                <div className="wizard-actions">
                  <select
                    aria-label={"Add template question to " + stage}
                    value=""
                    onChange={(e) => {
                      const q = bank.find((x) => x.id === e.target.value);
                      if (q) update({ questions: [...draft.questions, q] });
                    }}
                  >
                    <option value="">Add template question…</option>
                    {bank
                      .filter(
                        (q) =>
                          q.stage === stage &&
                          !draft.questions.some((x: R) => x.id === q.id),
                      )
                      .map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.concept} · {q.prompt}
                        </option>
                      ))}
                  </select>
                  <button
                    className="button secondary"
                    onClick={() =>
                      update({
                        questions: [
                          ...draft.questions,
                          {
                            id: "custom-" + crypto.randomUUID(),
                            stage,
                            prompt: "",
                            kind: "number",
                            answer: "",
                            concept: "Factor pairs",
                            objective: draft.objective,
                            explanation: "",
                            difficulty: 1,
                          },
                        ],
                      })
                    }
                  >
                    Write a question
                  </button>
                </div>
              )}
            </section>
          ))}
          <p className="fine">
            Full cycles must cover the same concepts with different questions in
            each stage.
          </p>
        </>
      )}
      {step === 2 && (
        <>
          <div className="check-types">
            {[
              ["quick", "Quick Check", "Find out what students know now."],
              [
                "independent",
                "Independent Check",
                "Check performance without permitted help.",
              ],
              [
                "full",
                "Full Learning Cycle",
                "Recommended · baseline, learning, verification, practice and retention.",
              ],
            ].map(([v, n, t]) => (
              <label
                key={v}
                className={draft.checkType === v ? "selected" : ""}
              >
                <input
                  type="radio"
                  name="checkType"
                  value={v}
                  checked={draft.checkType === v}
                  onChange={() => update({ checkType: v })}
                />
                <strong>{n}</strong>
                <span>{t}</span>
              </label>
            ))}
          </div>
          <details>
            <summary>Assessment conditions and advanced settings</summary>
            <Field label="Supervision">
              <select
                value={draft.mode}
                onChange={(e) => update({ mode: e.target.value })}
              >
                <option value="unsupervised">
                  Unsupervised self-check · self-paced
                </option>
                <option value="supervised">
                  Teacher-supervised · teacher opens each window
                </option>
              </select>
            </Field>
            <p className="fine">
              Browser activity cannot prove independence. Supervised results
              rely on the teacher actually enforcing the stated conditions.
            </p>
            <Field label="Time per assessment (minutes)">
              <input
                type="number"
                min={5}
                max={120}
                value={draft.timeLimit}
                onChange={(e) => update({ timeLimit: Number(e.target.value) })}
              />
            </Field>
            <Field label="Retention interval (days)">
              <input
                type="number"
                min={1}
                max={30}
                value={draft.delayDays}
                onChange={(e) => update({ delayDays: Number(e.target.value) })}
              />
            </Field>
            <Field label="Review time (minutes)">
              <input
                type="number"
                min={1}
                max={30}
                value={draft.reviewMinutes}
                onChange={(e) =>
                  update({ reviewMinutes: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Allowed resources">
              <textarea
                maxLength={500}
                value={draft.resources}
                onChange={(e) => update({ resources: e.target.value })}
              />
            </Field>
            <p className="fine">
              Confidence ratings stay enabled for calibration. Targeted practice
              uses concepts missed in verification.
            </p>
          </details>
        </>
      )}
      {step === 3 && (
        <>
          <dl className="assignment-summary">
            <dt>Class</dt>
            <dd>{data.classes.find((c: R) => c.id === draft.classId)?.name}</dd>
            <dt>Objective</dt>
            <dd>{draft.objective}</dd>
            <dt>Check type</dt>
            <dd>
              {draft.checkType === "full"
                ? "Full Learning Cycle"
                : draft.checkType === "quick"
                  ? "Quick Check"
                  : "Independent Check"}
            </dd>
            <dt>Questions</dt>
            <dd>
              {questions.length} across {stages.length} assessment
              {stages.length > 1 ? "s" : ""}; approximately{" "}
              {questions.length * 2} minutes total, excluding learning and
              review
            </dd>
            <dt>Conditions</dt>
            <dd>
              {draft.mode}; {draft.timeLimit}-minute limit per assessment
            </dd>
            {draft.checkType === "full" && (
              <>
                <dt>Retention</dt>
                <dd>{draft.delayDays} days after verification</dd>
              </>
            )}
          </dl>
          <Field label="Due date (optional, local time)">
            <input
              type="datetime-local"
              value={draft.due}
              onChange={(e) => update({ due: e.target.value })}
            />
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.reviewed}
              onChange={(e) =>
                setDraft((d) => ({ ...d, reviewed: e.target.checked }))
              }
            />
            I reviewed the questions, expected answers, scoring and classroom
            suitability.
          </label>
          <p className="fine">
            Follow your school’s rules for student participation and consent.
            Research enrolment remains a separate process. Your setup duration
            will be recorded when you assign.
          </p>
        </>
      )}
      <div className="wizard-actions">
        {step > 0 && (
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => setStep(step - 1)}
          >
            Back
          </button>
        )}
        {step < 3 ? (
          <button className="button" disabled={!ready || busy} onClick={next}>
            Continue
          </button>
        ) : (
          <button
            className="button"
            disabled={busy || !draft.reviewed}
            onClick={async () => {
              try {
                setError("");
                const r = await api(
                  "assign",
                  {
                    ...draft,
                    questions,
                    dueAt: draft.due ? new Date(draft.due).getTime() : null,
                    setupMs: Math.min(86400000, Date.now() - started),
                  },
                  false,
                );
                setReady(false);
                await pendingSave.current;
                await api("save-check-draft", { draft: null }, false);
                await onAssigned(r.id);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            {busy ? "Assigning…" : "Assign to Students"}
          </button>
        )}
      </div>
      <p className="fine">{draftStatus}</p>
    </div>
  );
}
