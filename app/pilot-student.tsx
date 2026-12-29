"use client";
import { useState } from "react";
import { Field } from "./ui";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
export function PilotStudent({
  pilot,
  api,
}: {
  pilot: R;
  api: (action: string, fields?: R, refresh?: boolean) => Promise<R>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [plan, setPlan] = useState<R | null>(null),
    [notice, setNotice] = useState("");
  const loadPlan = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api("pilot-ai-plan", {}, false);
      setPlan({ ...r, decisionId: pilot.decisionId });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const run = async (action: string, fields: R) => {
    setBusy(true);
    setError("");
    try {
      await api(action, fields);
      setNotice("Saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (
    e: React.FormEvent<HTMLFormElement>,
    action: string,
    extra: R = {},
  ) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    void run(action, {
      ...f,
      ...extra,
      ...(f.confidence !== undefined
        ? { confidence: f.confidence === "" ? null : Number(f.confidence) }
        : {}),
    });
  };
  const q = pilot.current;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            MY LEARNING {pilot.synthetic ? "· SYNTHETIC VALIDATION DATA" : ""}
          </div>
          <h1>{pilot.title}</h1>
          <p>{pilot.objective}</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <section className="card">
        <h2>{q ? "Your next question" : "Progress review"}</h2>
        <p>{pilot.decision.reason}</p>
        {q ? (
          <form
            key={pilot.decisionId}
            onSubmit={(e) =>
              submit(e, "pilot-answer", { decisionId: pilot.decisionId })
            }
          >
            <p className="eyebrow">{q.phase}</p>
            <h3>{q.prompt}</h3>
            {q.options ? (
              <Field label="Your answer">
                <select name="answer" required defaultValue="">
                  <option value="">Choose an answer</option>
                  {q.options.map((o: string) => (
                    <option key={o} value={o.split(" ")[0]}>
                      {o}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Your answer">
                <input
                  name="answer"
                  required
                  maxLength={200}
                  autoComplete="off"
                />
                <small>
                  Use x, parentheses, +, −, *, / and ^2. Separate roots with
                  commas.
                </small>
              </Field>
            )}
            <Field label="How confident are you before feedback? (0–100%)">
              <input
                name="confidence"
                type="number"
                min={0}
                max={100}
                step={1}
                required
              />
            </Field>
            <Field label="Explain your thinking (optional)">
              <textarea name="reasoning" maxLength={500} />
            </Field>
            {pilot.hints.map((h: string, i: number) => (
              <p className="alert" key={i}>
                Hint {i + 1}: {h}
              </p>
            ))}
            {(pilot.aiHints ?? []).map((h: R, i: number) => (
              <p className="alert" key={h.id ?? i}>
                Coaching hint {i + 1} (
                {h.source === "ai" ? "AI-assisted" : "offline fallback"}):{" "}
                {h.text}
              </p>
            ))}
            <div className="wizard-actions">
              <button className="button" disabled={busy}>
                Check my answer
              </button>
              {q.phase === "practice" &&
                pilot.hints.length < (q.hintCount ?? 0) && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      run("pilot-hint", { decisionId: pilot.decisionId })
                    }
                  >
                    Show next hint
                  </button>
                )}
              {q.phase === "practice" &&
                (pilot.aiHints?.length ?? 0) <
                  (pilot.aiHintLimit ?? 0) && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      run("pilot-ai-hint", { decisionId: pilot.decisionId })
                    }
                  >
                    Get a coaching hint
                  </button>
                )}
            </div>
          </form>
        ) : (
          <>
            <p>
              {pilot.decision.kind === "complete"
                ? "You met the criteria on these reassessment questions."
                : "Ask your teacher to review the evidence with you."}
            </p>
            {pilot.attempts.length > 0 && (
              <div>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void loadPlan()}
                >
                  {plan?.decisionId === pilot.decisionId
                    ? "Refresh study plan"
                    : "Get my study plan"}
                </button>
                {plan && plan.decisionId === pilot.decisionId && (
                  <div>
                    <h3>Your study plan</h3>
                    <p>{plan.plan.summary}</p>
                    <ol>
                      {(plan.plan.steps ?? []).map(
                        (step: string, i: number) => (
                          <li key={i}>{step}</li>
                        ),
                      )}
                    </ol>
                    <p className="fine">{plan.plan.caveat}</p>
                    <p className="fine">
                      Source:{" "}
                      {plan.source === "ai"
                        ? "AI-assisted"
                        : "offline fallback"}
                      {plan.cached ? " (cached)" : ""}. Only your recorded
                      responses and assignment objective are used.
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
      <section className="card">
        <h2>My progress</h2>
        <p>
          {pilot.attempts.length} questions answered. Practice completion alone
          is not mastery.
        </p>
        {pilot.decision.mastery.map((m: R) => (
          <p key={m.concept}>
            {m.concept.replaceAll("_", " ")}: {m.correct}/{m.required}{" "}
            reassessment criteria · {m.status.replaceAll("_", " ")}. {m.caveat}
          </p>
        ))}
      </section>
      <section className="card">
        <h2>Feedback and reflection</h2>
        {!pilot.attempts.length && (
          <p>Answer a question to see feedback here.</p>
        )}
        {[...pilot.attempts].reverse().map((a: R) => (
          <details key={a.id} open={a.id === pilot.attempts.at(-1)?.id}>
            <summary>
              {a.item.prompt} · {a.verification.status.replaceAll("_", " ")}
            </summary>
            <p>
              Your answer: {a.answer}. Confidence before feedback:{" "}
              {a.confidence ?? "Missing"}
              {a.confidence == null ? "" : "%"}.
            </p>
            <p>{a.verification.reason}</p>
            <p>{a.explanation}</p>
            <p>Reviewed answer: {a.expected}</p>
            <form
              onSubmit={(e) => submit(e, "pilot-revise", { attemptId: a.id })}
            >
              <Field label="Try a revised answer (assisted practice)">
                <input name="answer" required maxLength={200} />
              </Field>
              <button className="button secondary" disabled={busy}>
                Save revision
              </button>
            </form>
            <form
              onSubmit={(e) => submit(e, "pilot-reflect", { attemptId: a.id })}
            >
              <Field label="What did you realize after checking your answer?">
                <textarea name="reflection" required maxLength={500} />
              </Field>
              <button className="button secondary" disabled={busy}>
                Save reflection
              </button>
            </form>
            <p className="fine">
              Revisions are recorded separately and do not replace your first
              answer or independent reassessment.
            </p>
            {pilot.events
              .filter((e: R) => e.data.attemptId === a.id)
              .map((e: R) => (
                <p key={e.id}>
                  {e.kind === "revision"
                    ? `Revision: ${e.data.answer} — ${e.data.verification.status}`
                    : `Reflection: ${e.data.reflection}`}
                </p>
              ))}
          </details>
        ))}
      </section>
    </>
  );
}
