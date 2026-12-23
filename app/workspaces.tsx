"use client";
import { useEffect, useState } from "react";
import { Field, Chart, ParticipantTable, stageName, fmt } from "./ui";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
type Action = (a: string, d?: R, r?: boolean) => Promise<R>;
const date = (n: number) => (n ? new Date(n).toLocaleString() : "No due date");
export function TeacherWorkspace({
  data,
  view,
  api,
  go,
  select,
  create,
  openParticipant,
}: {
  data: R;
  view: string;
  api: Action;
  go: (v: string) => void;
  select: (id: string) => Promise<void>;
  create: () => void;
  openParticipant: (p: R) => void;
}) {
  const [classId, setClassId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState("");
  const s = data.selected,
    m = data.metrics;
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const link = (c: R) =>
    `${window.location.origin}/?view=join&class=${c.join_code}`;
  const copy = (c: R) =>
    run(async () => {
      await navigator.clipboard.writeText(link(c));
      setCopied(c.id);
    });
  const classForm = (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const name = new FormData(form).get("name");
        void run(async () => {
          const r = await api("create-class", { name });
          setClassId(r.id);
          form.reset();
        });
      }}
    >
      <Field label="Class name">
        <input
          name="name"
          placeholder="e.g. Year 8 Science"
          required
          maxLength={100}
        />
      </Field>
      <button className="button" disabled={busy}>
        Create class
      </button>
    </form>
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR TEACHING WORKSPACE</div>
          <h1>
            {view === "classes"
              ? "Your classes"
              : view === "insights"
                ? "From evidence to next steps"
                : view === "settings"
                  ? "Settings"
                  : "Welcome back."}
          </h1>
          <p>
            {view === "teacher"
              ? "Choose a class, see what needs attention, and plan the next check."
              : view === "classes"
                ? "Invite students and keep their checks in one place."
                : view === "insights"
                  ? "What can students demonstrate, where are the gaps, and what comes next?"
                  : "Manage your account and classroom preferences."}
          </p>
        </div>
        {view !== "settings" && data.classes.length > 0 && (
          <button className="button" onClick={create}>
            + Create Check
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {view === "teacher" && data.overview && data.sessions.length > 0 && (
        <section className="card">
          <h2>Needs attention</h2>
          <p>
            <strong>{data.overview.needsPractice}</strong> students have gaps in
            verification. <strong>{data.overview.upcomingRetention}</strong>{" "}
            retention checks are upcoming or due.
          </p>
          <p className="fine">
            Select a check below to see who needs practice and decide what to
            revisit.
          </p>
        </section>
      )}
      {view === "settings" ? (
        <div className="simple-stack">
          <section className="card">
            <h2>Account</h2>
            <p>{data.user.name} · Teacher</p>
            <p className="muted">
              Your account works independently. A school invitation is optional
              and does not give access to other teachers’ classes.
            </p>
            <p className="fine">
              Email is used as your login identifier. Email verification,
              password recovery and account deletion support are not yet
              automated.
            </p>
          </section>
          <section className="card">
            <h2>Change password</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fields = Object.fromEntries(new FormData(form));
                void run(async () => {
                  await api("change-password", fields);
                  form.reset();
                  setCopied("password");
                });
              }}
            >
              <Field label="Current password">
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field>
              <Field label="New password">
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <button
                className="button secondary"
                disabled={busy || data.user.synthetic}
              >
                Update password
              </button>
              {copied === "password" && (
                <p role="status">
                  Password updated. Other sessions have been signed out.
                </p>
              )}
            </form>
          </section>
          <section className="card">
            <h2>Privacy and accessibility</h2>
            <p>
              Students use a learning name and private password. Avoid full
              names or sensitive personal details. Keyboard navigation, labeled
              controls and reduced-motion preferences are supported.
            </p>
            <a href="/research-guide.html" target="_blank">
              Read the pilot and data guidance
            </a>
          </section>
          <section className="card">
            <h2>Advanced workspace</h2>
            <p>
              Research comparisons, exports, scoped researcher access and data
              deletion are available for checks you own. Research claims require
              a consented study design.
            </p>
            <button className="button secondary" onClick={() => go("research")}>
              Open authorized research tools
            </button>
          </section>
        </div>
      ) : (
        <>
          {(view === "teacher" || view === "classes") && (
            <>
              <section className="card">
                <h2>
                  {data.classes.length ? "Classes" : "Create your first class"}
                </h2>
                {!data.classes.length && (
                  <p>
                    Give your class a name, then create a check and share its
                    join link.
                  </p>
                )}
                {classForm}
                <div className="class-grid">
                  {data.classes.map((c: R) => (
                    <article key={c.id} className="class-tile">
                      <button
                        className="text-button"
                        onClick={() => {
                          setClassId(c.id);
                          go("classes");
                        }}
                      >
                        <h3>{c.name}</h3>
                      </button>
                      <p>
                        {c.members} students ·{" "}
                        {
                          data.sessions.filter((x: R) => x.class_id === c.id)
                            .length
                        }{" "}
                        checks
                      </p>
                      <div className="join-code">
                        Class code{" "}
                        <strong>{c.join_code ?? "Generate a code"}</strong>
                      </div>
                      {c.join_code ? (
                        <>
                          <button
                            className="button secondary"
                            onClick={() => copy(c)}
                          >
                            {copied === c.id ? "Link copied" : "Copy join link"}
                          </button>
                          <details>
                            <summary>View join link</summary>
                            <input
                              aria-label="Student join link"
                              readOnly
                              value={
                                typeof window === "undefined" ? "" : link(c)
                              }
                              onFocus={(e) => e.target.select()}
                            />
                          </details>
                        </>
                      ) : (
                        <button
                          className="button secondary"
                          onClick={() =>
                            run(() => api("rotate-class", { classId: c.id }))
                          }
                        >
                          Generate join code
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </section>
              {view === "classes" && data.classes.length > 0 && (
                <section className="card">
                  <h2>Class members</h2>
                  <Field label="Class">
                    <select
                      value={classId}
                      onChange={(e) => setClassId(e.target.value)}
                    >
                      <option value="">All classes</option>
                      {data.classes.map((c: R) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {data.members.filter(
                    (x: R) => !classId || x.class_id === classId,
                  ).length ? (
                    <ul>
                      {data.members
                        .filter((x: R) => !classId || x.class_id === classId)
                        .map((x: R) => (
                          <li key={x.id}>
                            {x.alias} ·{" "}
                            {
                              data.classes.find((c: R) => c.id === x.class_id)
                                ?.name
                            }
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p>
                      Share your class link. Students will appear here after
                      joining.
                    </p>
                  )}
                  {classId && (
                    <details>
                      <summary>Manage class</summary>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = new FormData(e.currentTarget).get(
                            "name",
                          );
                          void run(() =>
                            api("rename-class", { classId, name }),
                          );
                        }}
                      >
                        <Field label="New class name">
                          <input name="name" required maxLength={100} />
                        </Field>
                        <button className="button secondary" disabled={busy}>
                          Rename class
                        </button>
                      </form>
                      <button
                        className="text-button"
                        onClick={() =>
                          run(() => api("rotate-class", { classId }))
                        }
                      >
                        Replace join code (old links stop working)
                      </button>
                    </details>
                  )}
                </section>
              )}
            </>
          )}
          <section className="card">
            <div className="section-heading">
              <h2>
                {view === "insights" ? "Choose a check" : "Assigned checks"}
              </h2>
            </div>
            {data.sessions.filter(
              (x: R) =>
                view !== "classes" || !classId || x.class_id === classId,
            ).length ? (
              <div className="check-list">
                {data.sessions
                  .filter(
                    (x: R) =>
                      view !== "classes" || !classId || x.class_id === classId,
                  )
                  .map((x: R) => (
                    <button
                      key={x.id}
                      className={
                        "check-row " + (s?.id === x.id ? "selected" : "")
                      }
                      onClick={() => run(async () => { await select(x.id); if (x.check_type === "pilot") go("evidence"); })}
                    >
                      <span>
                        <strong>{x.name}</strong>
                        <small>
                          {x.class_name} · {x.participants} participants ·{" "}
                          {date(x.due_at)}
                        </small>
                      </span>
                      <span>View results →</span>
                    </button>
                  ))}
              </div>
            ) : (
              <p>No checks yet. Create a check when your class is ready.</p>
            )}
          </section>
          {s?.workflow === "adaptive" && <section className="card"><h2>{s.name}</h2><button className="button" onClick={()=>go("evidence")}>Open pilot learning evidence</button></section>}
          {s && m && s.workflow !== "adaptive" && (
            <>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{s.name}</h2>
                    <p>
                      {s.mode === "supervised"
                        ? "Teacher-declared supervised performance"
                        : "Unsupervised self-check results"}{" "}
                      · {m.completed}/{data.participants.length} complete
                    </p>
                  </div>
                  <button
                    className="button secondary"
                    onClick={() => go("insights")}
                  >
                    View insights
                  </button>
                </div>
                {s.workflow === "guided" || s.workflow === "legacy" ? (
                  <p>
                    <button
                      className="button secondary"
                      onClick={() => go("assessments")}
                    >
                      Manage assessment windows and questions
                    </button>
                  </p>
                ) : (
                  <p className="fine">
                    Students progress at their own pace. Results do not
                    establish that outside help was absent.
                  </p>
                )}
                <Chart stages={m.stages} />
                {s.questions?.some((q: R) => q.teacherAuthored) && <p className="fine">Misconception labels are teacher-defined wrong-answer signals, not confirmed diagnoses. Retention includes shared questions plus items matching Verification signals; uncertain or absent signals use the shared path. Different personalized forms are not directly comparable measures of ability.</p>}
                <div className="next-actions">
                  <h3>What should I do next?</h3>
                  {Object.entries(m.misconceptions).length ? (
                    <ul>
                      {Object.entries(m.misconceptions)
                        .slice(0, 3)
                        .map(([concept, n]) => (
                          <li key={concept}>
                            Revisit <strong>{concept}</strong>: {String(n)}{" "}
                            incorrect responses. Use the individual results to
                            choose who needs practice.
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p>
                      Invite students to complete a check before drawing
                      conclusions about learning.
                    </p>
                  )}
                  <p>
                    {
                      data.participants.filter(
                        (p: R) =>
                          p.attempts.some(
                            (a: R) =>
                              a.retentionDue && a.retentionDue <= Date.now(),
                          ) &&
                          !p.attempts.some(
                            (a: R) => a.stage === "delayed" && a.submitted,
                          ),
                      ).length
                    }{" "}
                    students have retention checks due.
                  </p>
                </div>
              </section>
              {view !== "teacher" && (
                <section className="card">
                  <h2>Individual learning evidence</h2>
                  <ParticipantTable data={data} onSelect={openParticipant} />
                  <details>
                    <summary>Confidence and measurement details</summary>
                    <p>
                      Confidence error (Brier score): {fmt(m.brier)}. Lower is
                      better; 0 is perfectly calibrated. This is an aggregate of
                      observed answers, not a mastery score.
                    </p>
                    <p>
                      Baseline and verification use different questions covering
                      the same selected concepts. Small samples, missing
                      responses and assessment conditions limit comparisons.
                      These teacher-reviewed forms are not psychometrically
                      validated.
                    </p>
                  </details>
                </section>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
export function ClassJoin({
  api,
  onJoined,
  busy,
}: {
  api: Action;
  onJoined: () => Promise<void>;
  busy: boolean;
}) {
  const [first, setFirst] = useState(true),
    [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          const d = Object.fromEntries(new FormData(e.currentTarget));
          await api("join-class", { ...d, newMember: first }, false);
          await onJoined();
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <Field label="Class code">
        <input
          name="code"
          required
          maxLength={20}
          defaultValue={
            typeof window === "undefined"
              ? ""
              : (new URLSearchParams(window.location.search).get("class") ?? "")
          }
        />
      </Field>
      <Field label="Learning name">
        <input
          name="alias"
          required
          minLength={3}
          maxLength={30}
          autoComplete="username"
          placeholder="e.g. learner17"
        />
      </Field>
      <Field label="Private password">
        <input
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete={first ? "new-password" : "current-password"}
        />
      </Field>
      <label className="check">
        <input
          type="checkbox"
          checked={first}
          onChange={(e) => setFirst(e.target.checked)}
        />
        Join for the first time
      </label>
      <p className="fine">
        Use a learning name rather than your full name. Keep your password: it
        lets you return to your saved work.
      </p>
      <button className="button full" disabled={busy}>
        {first ? "Join class" : "Return to class"}
      </button>
    </form>
  );
}
export function StudentWorkspace({
  data,
  view,
  api,
  start,
  learn,
  practice,
}: {
  data: R;
  view: string;
  api: Action;
  start: (stage: string) => Promise<void>;
  learn: () => Promise<void>;
  practice: () => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = data.session,
    as = data.attempts ?? [],
    reports = data.reports ?? [];
  const done = (stage: string) =>
    as.some((a: R) => a.stage === stage && a.submitted);
  let next = "baseline";
  if (s?.checkType === "independent")
    next = done("immediate") ? "complete" : "immediate";
  else if (done("baseline"))
    next =
      s?.checkType === "quick"
        ? "complete"
        : !data.participant?.learningStarted
          ? "learning"
          : !done("immediate")
            ? "immediate"
            : !data.participant?.reviewCompleted
              ? "practice"
              : !done("delayed")
                ? "delayed"
                : "complete";
  const due = as.find((a: R) => a.stage === "immediate")?.retentionDue;
  const waiting = next === "delayed" && due > clock;
  const waitingReview =
    next === "practice" &&
    s?.workflow !== "self-paced" &&
    !s?.release?.includes("immediate");
  const windowClosed =
    s &&
    ["baseline", "immediate", "delayed"].includes(next) &&
    s.workflow !== "self-paced" &&
    (s.stage !== next || s.windowEnds < clock);
  const latest = reports.filter((r: R) => !r.withheld).at(-1);
  const rows = latest?.rows ?? [];
  const concepts = Array.from(
    new Set<string>([
      ...Object.keys(data.materials ?? {}),
      ...rows.map((r: R) => r.concept),
    ]),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{data.className ?? "YOUR LEARNING"}</div>
          <h1>
            {view === "learning"
              ? "My Learning"
              : view === "progress"
                ? "Your progress"
                : "One step at a time."}
          </h1>
          <p>{s?.name ?? "Choose an assigned check to begin."}</p>
        </div>
      </div>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {view === "student" && (
        <>
          {s && (
            <>
              {as.some((a: R) => a.submitted == null) && (
                <section className="card alert warning">
                  <div className="eyebrow">RESUME YOUR CHECK</div>
                  <h2>You have an unfinished assessment</h2>
                  <p>
                    You started a check but haven&rsquo;t submitted it yet. Your
                    answers are saved as a draft. Continue where you left off.
                  </p>
                  <button
                    className="button"
                    onClick={() =>
                      run(async () => {
                        const unsubmitted = as.find(
                          (a: R) => a.submitted == null,
                        );
                        if (unsubmitted) await start(unsubmitted.stage);
                      })
                    }
                  >
                    Resume Check
                  </button>
                </section>
              )}
              <section className="card next-task">
              <span className="eyebrow">YOUR NEXT STEP</span>
              <h2>
                {next === "complete"
                  ? "Check complete"
                  : waiting
                    ? "Retention check scheduled"
                    : next === "learning"
                      ? "Build your understanding"
                      : next === "practice"
                        ? "Strengthen what needs practice"
                        : stageName[next]}
              </h2>
              <p>
                {waiting
                  ? `Come back ${date(due)}.`
                  : windowClosed || waitingReview
                    ? "Your teacher will open this assessment window."
                    : next === "complete"
                      ? "Your saved results are ready in Progress."
                      : next === "learning"
                        ? "Use the learning guide and your permitted resources."
                        : next === "practice"
                          ? `Take ${s.reviewMinutes} minutes to review and retrieve what you learned.`
                          : `About ${s.timeLimit ?? 20} minutes available. Answer each question and rate your confidence.`}
              </p>
              {!waiting && next !== "complete" && (
                <button
                  className="button"
                  disabled={busy || windowClosed || waitingReview}
                  onClick={() =>
                    run(async () => {
                      if (next === "learning") await learn();
                      else if (next === "practice") {
                        if (!data.participant.reviewStarted)
                          await api("review-start");
                        practice();
                      } else await start(next);
                    })
                  }
                >
                  {windowClosed || waitingReview
                    ? "Waiting for teacher"
                    : next === "learning"
                      ? "Continue Learning"
                      : next === "practice"
                        ? "Start practice"
                        : "Start Check"}
                </button>
              )}
              {next === "practice" && data.participant.reviewStarted && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => run(() => api("review-complete"))}
                >
                  Finish review
                </button>
              )}
              <p className="fine">
                {s.mode === "supervised"
                  ? "Teacher-declared supervised conditions"
                  : "Unsupervised self-check — results do not prove independence"}
                . {s.resources}
              </p>
              <p className="fine">
                {s.dueAt
                  ? `Assignment due ${date(s.dueAt)}. Late work is saved.`
                  : ""}
              </p>
            </section>
              </>)
            }
          {data.assignments && (
            <section className="card">
              <h2>Assigned checks</h2>
              {data.assignments.length ? (
                data.assignments.map((a: R) => (
                  <button
                    key={a.id}
                    className="check-row"
                    disabled={busy}
                    onClick={() =>
                      run(() => api("open-check", { sessionId: a.id }))
                    }
                  >
                    <span>
                      <strong>{a.name}</strong>
                      <small>
                        {a.objective} · {date(a.due_at)}
                      </small>
                    </span>
                    <span>Open →</span>
                  </button>
                ))
              ) : (
                <p>Your teacher has not assigned a check yet.</p>
              )}
            </section>
          )}
        </>
      )}
      {view === "learning" && (
        <section className="card">
          <h2>Concepts and next steps</h2>
          {!concepts.length && (
            <p>
              Complete a check to see which concepts need practice. Feedback may
              wait for your teacher to close the window.
            </p>
          )}
          {([
            [
              "Demonstrated in this check",
              (c: string) =>
                rows.some((r: R) => r.concept === c) &&
                rows
                  .filter((r: R) => r.concept === c)
                  .every((r: R) => r.correct),
            ],
            [
              "Needs More Practice",
              (c: string) => rows.some((r: R) => r.concept === c && !r.correct),
            ],
            [
              "Not Checked Yet",
              (c: string) => !rows.some((r: R) => r.concept === c),
            ],
          ] as const).map(([title, predicate]) => (
            <div key={title}>
              <h3>{title}</h3>
              <ul>
                {concepts.filter(predicate).map((c) => (
                  <li key={c}>
                    <strong>{c}</strong>
                    {title === "Needs More Practice" && (
                      <p>
                        {data.materials?.[c] ??
                          "Review your response and explanation in Progress."}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="fine">
            {s?.mode === "supervised"
              ? "Independent evidence depends on the supervision actually provided."
              : "These are unsupervised observations, not verified independent mastery."}
          </p>
        </section>
      )}
      {view === "progress" && (
        <section className="card">
          <h2>Your recorded learning</h2>
          {!reports.length && (
            <p>No completed checks yet. Start your next task from Home.</p>
          )}
          {reports.map((r: R) => (
            <article key={r.stage} className="result-block">
              <h3>{stageName[r.stage]}</h3>
              {r.withheld ? (
                <p>
                  Submitted. Feedback opens after the teacher closes the window.
                </p>
              ) : (
                <>
                  <p>
                    <strong>{Math.round(r.score)}%</strong> correct · confidence
                    error {fmt(r.brier)} (lower is better)
                  </p>
                  <details>
                    <summary>Review answers and explanations</summary>
                    {r.rows.map((row: R) => (
                      <div key={row.id}>
                        <h4>
                          {row.concept} ·{" "}
                          {row.correct ? "Correct" : "Keep practising"}
                        </h4>
                        <p>
                          Your answer: {row.answer} · Expected:{" "}
                          {row.correctAnswer}
                        </p>
                        <p>{row.explanation}</p>
                      </div>
                    ))}
                  </details>
                </>
              )}
            </article>
          ))}
          {reports.some((r: R) => r.stage === "baseline" && !r.withheld) &&
            reports.some((r: R) => r.stage === "immediate" && !r.withheld) && (
              <p>
                Change from baseline:{" "}
                {Math.round(
                  reports.find((r: R) => r.stage === "immediate").score -
                    reports.find((r: R) => r.stage === "baseline").score,
                )}{" "}
                percentage points on these different questions.
              </p>
            )}
          {due && <p>Retention follow-up: {date(due)}</p>}
          <p className="fine">
            Results describe this check and its conditions. They are not a
            guarantee of lasting understanding or an estimate of the effect of
            AI.
          </p>
        </section>
      )}
    </>
  );
}
