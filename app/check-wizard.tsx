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
  authenticated = true,
  initialDraft,
  onDraftChange,
  authentication,
}: {
  data: R;
  api: (a: string, d?: R, r?: boolean) => Promise<R>;
  onAssigned: (id: string) => Promise<void>;
  busy: boolean;
  authenticated?: boolean;
  initialDraft?: R | null;
  onDraftChange?: (draft: R) => void;
  authentication?: React.ReactNode;
}) {
  const [step, setStep] = useState(0),
    [started] = useState(Date.now),
    [error, setError] = useState("");
  const [draft, setDraft] = useState<R>(() => initialDraft ?? ({
    classId: data.classes[0]?.id ?? "",
    className: "",
    name: "",
    objective: "",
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
    shuffle: false,
  }));
  const [preview, setPreview] = useState(false),
    [ready, setReady] = useState(!authenticated),
    [importBank, setImportBank] = useState(false),
    [banks, setBanks] = useState<R[]>([]),
    [bankName, setBankName] = useState(""),
    [bankPublic, setBankPublic] = useState(false);
  const [savedConflict, setSavedConflict] = useState<R | null>(null);
  const rememberDraft = useEffectEvent(() => onDraftChange?.(draft));
  useEffect(() => { rememberDraft(); }, [draft]);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  const [savedDraft, setSavedDraft] = useState<R | null>(null);
  const [failedDraft, setFailedDraft] = useState<R | null>(null);
  const draftStatus = !authenticated ? "Unsaved draft — kept only on this page until you sign in. Reloading clears it." : !ready ? "Loading draft…" : failedDraft === draft
    ? "Draft not saved. Check your connection before leaving."
    : savedDraft === draft ? "Draft saved to your account." : "Saving draft…";
  const loadTemplates = useEffectEvent(() => api("templates", {}, false));
  useEffect(() => {
    let active = true;
    if (!authenticated) return;
    loadTemplates()
      .then((r) => {
        if (!active) return;
        if (r.authoringVersion !== "generic-retention-v1") {
          setError("Teacher authoring is awaiting its compatible backend update. Your draft has not been published.");
          return;
        }
        if (r.draft) {
          try {
            const saved = JSON.parse(r.draft);
            if (initialDraft) { setSavedConflict(saved); return; }
            setDraft(saved);
          } catch { setError("Saved draft could not be read. Start a new check."); }
        }
        setReady(true);
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [authenticated, initialDraft]);
  useEffect(() => {
    if (!ready || !authenticated) return;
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
  }, [draft, ready, authenticated]);
  const update = (d: R) =>
    setDraft((old) => ({ ...old, ...d, reviewed: false }));
  const stages =
    draft.checkType === "quick"
      ? ["baseline"]
      : draft.checkType === "independent"
        ? ["immediate"]
        : ["baseline", "immediate", "delayed"];
  const questions = draft.questions.filter((q: R) => stages.includes(q.stage));
  const edit = (id: string, field: string, value: unknown) =>
    update({
      questions: draft.questions.map((q: R) =>
        q.id === id ? { ...q, [field]: value, ...(field === "answer" ? { patterns: Object.fromEntries(Object.entries(q.patterns ?? {}).filter(([key]) => key !== value)) } : {}) } : q,
      ),
    });
  const next = () => {
    setError("");
    if (
      step === 0 &&
      ((authenticated ? !draft.classId : !draft.className?.trim()) || !draft.name.trim() || !draft.objective.trim())
    ) {
      setError("Choose a class and complete the name and objective.");
      return;
    }
    if (step === 1 && stages.some((stage) => !questions.some((q: R) => q.stage === stage))) {
      setError("Write at least one question for each required assessment stage.");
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
      {savedConflict && <section className="alert" role="status"><p>You already have a saved account draft. Choose which one to continue before saving.</p><button className="button secondary" onClick={() => { setDraft(savedConflict); setSavedConflict(null); setReady(true); }}>Resume saved account draft</button><button className="button" onClick={() => { setSavedConflict(null); setReady(true); }}>Use this page’s draft instead</button></section>}
      {step === 0 && (
        <>
          {authenticated && data.classes.length > 0 && <Field label="Class"><select value={draft.classId} onChange={(e) => update({ classId: e.target.value })}><option value="">Choose a class</option>{data.classes.map((c: R) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          {(!authenticated || !draft.classId) && <div className="class-setup">
            <Field label="Class name"><input value={draft.className ?? ""} maxLength={100} placeholder="e.g. Year 8 Science" onChange={(e) => update({ className: e.target.value })} /></Field>
            {authenticated && <button className="button secondary" disabled={busy || !ready || !draft.className?.trim()} onClick={async () => { try { const r = await api("create-class", { name: draft.className }); update({ classId: r.id }); } catch (e) { setError((e as Error).message); } }}>Create class</button>}
          </div>}
          <Field label="Check name">
            <input
              value={draft.name}
              maxLength={100}
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
          <Field label="Learning objective">
            <textarea
              value={draft.objective}
              maxLength={500}
              onChange={(e) => update({ objective: e.target.value })}
            />
          </Field>
          <p className="fine">
            Any subject, using teacher-authored multiple-choice or numeric questions. Answer keys are scored automatically; explanations and essays are not assessed. Review question accuracy and suitability yourself.
          </p>
          {!authenticated && authentication}
        </>
      )}
      {step === 1 && (
        <>
          <p>
            Review parallel forms for the full cycle. Quick and Independent
            checks use only their relevant form.
          </p>
          <div className="wizard-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setPreview(!preview)}
            >
              {preview ? "Show answers and editing" : "Preview student questions"}
            </button>
            {data.priority2 === true && <button
              type="button"
              className="button secondary"
              disabled={!authenticated || !ready || busy}
              onClick={() => setImportBank(true)}
            >
              Import from question bank
            </button>}
          </div>
          {importBank && data.priority2 === true && (
            <section className="card">
              <h3>Import from Question Bank</h3>
              <p className="fine">
                Select a shared question bank to import questions into this check.
              </p>
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    const r = await api("list-question-banks", {}, false);
                    if (r.ok && r.banks) setBanks(r.banks);
                  } catch (e) { setError((e as Error).message); }
                }}
              >
                Load question banks
              </button>
              <details>
                <summary>Save current questions to a bank</summary>
                <Field label="Bank name"><input value={bankName} maxLength={100} onChange={e => setBankName(e.target.value)} /></Field>
                <label className="check"><input type="checkbox" checked={bankPublic} onChange={e => setBankPublic(e.target.checked)} /> Share with other teachers (questions and answer keys; no student details)</label>
                <button type="button" className="button secondary" disabled={busy || !bankName.trim() || !questions.length} onClick={async () => {
                  try {
                    await api("save-question-bank", {name: bankName, visibility: bankPublic ? "public" : "private", questions}, false);
                    setBankName(""); setBankPublic(false);
                    const r = await api("list-question-banks", {}, false);
                    if (r.ok && r.banks) setBanks(r.banks);
                  } catch (e) { setError((e as Error).message); }
                }}>Save bank</button>
              </details>
              {banks.length > 0 && (
                <div className="bank-list">
                  {banks.map((b: R) => (
                    <div key={b.id} className="bank-item">
                      <strong>{b.name}</strong>
                      <span className="fine">
                        {b.question_count} questions · {b.visibility}
                      </span>
                      <button
                        className="button secondary small"
                        onClick={async () => {
                          try {
                          const r = await api(
                            "import-question-bank",
                            { bankId: b.id },
                            false,
                          );
                          if (r.ok && r.questions) {
                            const newQuestions = r.questions.map(
                              (q: string, i: number) => {
                                try {
                                  const parsed = JSON.parse(q);
                                  return {
                                    ...parsed,
                                    id: `bank-${crypto.randomUUID()}-${i}`,
                                    stage: stages.includes(parsed.stage) ? parsed.stage : stages[0],
                                  };
                                } catch {
                                  return {
                                    id: `bank-${crypto.randomUUID()}-${i}`,
                                    stage: stages[0],
                                    prompt: q,
                                    kind: "number",
                                    answer: "",
                                    concept: "",
                                    objective: "",
                                    explanation: "",
                                    patterns: {},
                                    difficulty: 1,
                                    teacherAuthored: true,
                                    formats: "A number or fraction.",
                                    validation: "Imported from question bank",
                                  };
                                }
                              },
                            );
                            setDraft((d: R) => ({
                              ...d,
                              questions: [...d.questions, ...newQuestions],
                              reviewed: false,
                            }));
                            setImportBank(false);
                          }
                          } catch (e) { setError((e as Error).message); }
                        }}
                      >
                        Import
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
          {stages.map((stage) => (
            <section key={stage} className="question-group">
              <h3>{stageName[stage]}</h3>
              {stage === "immediate" && <p className="fine">Map distinct wrong options to your own misconception labels. A match records an evidence signal, not a confirmed diagnosis.</p>}
              {stage === "delayed" && <p className="fine">Write new questions for the later retention check. Include a shared question for every concept, then separate items for each Verification misconception. Unmapped or absent evidence gets the shared path.</p>}
              {draft.questions
                .filter((q: R) => q.stage === stage)
                .map((q: R) => (
                  <details key={q.id} className="question-editor" open={!q.prompt}>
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
                          <input value={q.concept} maxLength={100} placeholder="The idea this question checks" onChange={(e) => edit(q.id, "concept", e.target.value)} />
                        </Field>
                        <Field label="Answer format">
                          <select
                            value={q.kind}
                            onChange={(e) => update({ questions: draft.questions.map((x: R) => x.id === q.id ? { ...x, kind: e.target.value, patterns: {}, answer: "", options: e.target.value === "choice" ? ["A. ", "B. ", "C. "] : undefined } : x) })}
                          >
                            <option value="number">Number</option>
                            {q.kind === "roots" && <option value="roots">Roots (existing question)</option>}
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
                        {q.kind === "choice" && stage === "immediate" && <fieldset className="evidence-mappings"><legend>Misconception evidence (optional)</legend>
                          {(q.options ?? []).filter((o: string) => /^[A-F][.) ]/.test(o) && o[0] !== q.answer).map((o: string) => <Field key={o[0]} label={`If answer ${o[0]}, evidence label`}><input value={q.patterns?.[o[0]] ?? ""} maxLength={100} placeholder="Leave blank for uncertain evidence" onChange={(e) => edit(q.id, "patterns", { ...q.patterns, [o[0]]: e.target.value })} /></Field>)}
                        </fieldset>}
                        {stage === "delayed" && <Field label="Retention path"><select value={q.retentionTargets?.[0] ?? ""} onChange={(e) => edit(q.id, "retentionTargets", e.target.value ? [e.target.value] : [])}><option value="">Shared — all learners, including uncertain evidence</option>{Array.from(new Set<string>(draft.questions.filter((x: R) => x.stage === "immediate").flatMap((x: R) => Object.values(x.patterns ?? {}) as string[]).filter(Boolean))).map((label) => <option key={label} value={label}>{label}</option>)}</select></Field>}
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
                            kind: "choice",
                            answer: "",
                            concept: "",
                            teacherAuthored: true,
                            patterns: {},
                            options: ["A. ", "B. ", "C. "],
                            ...(stage === "delayed" ? { retentionTargets: [] } : {}),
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
            each stage. Practice reuses completed Verification questions; delayed questions stay separate. Scores on different personalized forms are descriptive, not directly comparable measures of ability.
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
            {data.priority2 === true && <label className="check">
              <input
                type="checkbox"
                checked={draft.shuffle === true}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, shuffle: e.target.checked }))
                }
              />
              Shuffle question order for each student (randomized forms)
            </label>}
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
      {!authenticated && step > 0 && <p className="fine">Your draft stays on this page. Return to Focus to sign in before creating a class or assigning.</p>}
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
            disabled={busy || !draft.reviewed || !authenticated || !ready}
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
