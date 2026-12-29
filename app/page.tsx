"use client";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  Download,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  BookOpen,
  BarChart3,
  Menu,
  X,
  Copy,
  CalendarDays,
  LockKeyhole,
} from "lucide-react";
import {
  Landing,
  Logo,
  Chip,
  Field,
  Empty,
  Chart,
  Metric,
  ParticipantTable,
  fmt,
  stageName,
} from "./ui";
import { PilotWorkspace } from "./pilot-workspace";
import { PilotStudent } from "./pilot-student";
import { EvidenceWalkthrough } from "./evidence-walkthrough";
import { CheckWizard } from "./check-wizard";
import { TeacherWorkspace, StudentWorkspace, ClassJoin } from "./workspaces";
import { GuardianDashboard } from "./guardian-dashboard";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
const date = (n: number) =>
  n ? new Date(n).toLocaleString() : "Not scheduled";
export default function App() {
  const [guestDraft, setGuestDraft] = useState<R | null>(null);
  const [handoffDraft, setHandoffDraft] = useState<R | null>(null);
  const [view, setView] = useState("home"),
    [data, setData] = useState<R | null>(null),
    [sid, setSid] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [modal, setModal] = useState(""),
    [roster, setRoster] = useState<R[]>([]),
    [credentials, setCredentials] = useState<R | null>(null),
    [mobile, setMobile] = useState(false),
    [detail, setDetail] = useState<R | null>(null),
    [assessment, setAssessment] = useState<R | null>(null),
    [answers, setAnswers] = useState<Record<string, R>>({}),
    [current, setCurrent] = useState(0),
    [questionStart, setQuestionStart] = useState(0),
    [practiceResult, setPracticeResult] = useState<R | null>(null);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>("[role=dialog]");
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        ) ?? [],
      );
    focusable()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModal("");
      if (e.key === "Tab") {
        const items = focusable(),
          first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [modal]);
  const go = (v: string) => {
    if (v !== "create-check") setHandoffDraft(null);
    setView(v);
    setError("");
    setNotice("");
    setMobile(false);
    window.history.replaceState({}, "", `/?view=${v}`);
  };
  async function load(selected = sid) {
    const res = await fetch(
      "/api/state" +
        (selected ? `?session=${encodeURIComponent(selected)}` : ""),
    );
    const d = (await res.json()) as R;
    if (!res.ok) throw Error(d.error);
    setData(d);
    if (d.user)
      setView((v) =>
        v === "home"
          ? d.user.role === "student"
            ? "student"
            : d.user.role === "researcher"
              ? "research"
              : "create-check"
          : v,
      );
    return d;
  }
  const initialize = useEffectEvent(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v) setView(v);
    try {
      const stored = sessionStorage.getItem("lp-demo-student");
      if (stored) setCredentials(JSON.parse(stored));
    } catch {
      // Stale or unavailable browser storage must not prevent loading the account.
      setCredentials(null);
    }
    void load("").catch((e) => setError(e.message));
  });
  // Read browser-only URL/storage after hydration, then fetch the account once.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { initialize(); }, []);
  async function api(action: string, fields: R = {}, refresh = true) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...fields }),
      });
      const result = (await res.json()) as R;
      if (!res.ok) throw Error(result.error);
      if (refresh) await load();
      return result;
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const pendingDraftSave = useRef<Promise<void>>(Promise.resolve());
  const [savedAnswers, setSavedAnswers] = useState<R | null>(null);
  const [failedAnswers, setFailedAnswers] = useState<R | null>(null);
  const draftStatus = failedAnswers === answers
    ? "Draft not saved — check your connection before leaving."
    : savedAnswers === answers ? "Draft saved" : "Saving…";
  useEffect(() => {
    if (!assessment) return;
    const timer = setTimeout(() => {
      // Preserve edit order even when an earlier request is slow.
      pendingDraftSave.current = pendingDraftSave.current
        .catch(() => {})
        .then(async () => {
          const response = await fetch("/api/action", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "save-draft", stage: assessment.stage, answers }),
          });
          if (!response.ok) throw Error("Draft could not be saved.");
          setSavedAnswers(answers);
        })
        .catch(() => setFailedAnswers(answers));
    }, 600);
    return () => clearTimeout(timer);
  }, [answers, assessment]);
  const safe = (f: () => Promise<unknown>) => {
    void f().catch((e) => setError(e.message));
  };
  async function demo() {
    await api("pilot-demo", {}, false);
    setSid("");
    setCredentials(null);
    try {
      sessionStorage.removeItem("lp-demo-student");
    } catch {
      // Demo creation uses the server session, not optional browser storage.
    }
    await load("");
    go("pilot");
  }
  async function select(id: string) {
    setSid(id);
    setDetail(null);
    await load(id);
  }
  async function change(action: string, fields: R = {}) {
    await api(action, { sessionId: sid, ...fields });
    setNotice("Saved.");
  }
  const fields = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
  };
  async function login(e: FormEvent<HTMLFormElement>, register = false) {
    const d = fields(e);
    await api(register ? "register" : "login", d, false);
    const state = await load("");
    setSid("");
    const hasGuestWork = guestDraft && (guestDraft.className?.trim() || guestDraft.name?.trim() || guestDraft.objective?.trim() || guestDraft.questions?.length);
    setHandoffDraft(hasGuestWork ? guestDraft : null);
    setGuestDraft(null);
    go(state.user.role === "researcher" ? "research" : "create-check");
  }
  async function join(e: FormEvent<HTMLFormElement>) {
    const d = fields(e);
    await api("join", d, false);
    setSid("");
    await load("");
    go("student");
  }
  const s = data?.selected,
    m = data?.metrics,
    student = data?.user?.role === "student";
  async function start(stage: string) {
    const r = await api("start", { stage }, false);
    setAnswers(r.draft ?? {});
    setCurrent(0);
    setQuestionStart(Date.now());
    setAssessment(r);
  }
  const capture = useCallback(() => {
    const q = assessment!.questions[current];
    setAnswers((a) => ({
      ...a,
      [q.id]: {
        ...a[q.id],
        timeMs: (a[q.id]?.timeMs ?? 0) + Date.now() - questionStart,
      },
    }));
    setQuestionStart(Date.now());
  }, [assessment, current, questionStart]);

  const submitting = useRef(false);
  const submit = useCallback(async () => {
    if (!assessment || submitting.current) return;
    submitting.current = true;
    try {
      const q = assessment.questions[current];
      const all = assessment!.questions.map((item: R) => ({
        id: item.id,
        ...answers[item.id],
        timeMs:
          (answers[item.id]?.timeMs ?? 0) +
          (item.id === q.id ? Date.now() - questionStart : 0),
      }));
      await api("submit", { stage: assessment!.stage, answers: all });
      setAssessment(null);
      setNotice(
        data?.session?.workflow === "self-paced"
          ? "Submitted and saved. Your next step is ready."
          : "Submitted. Feedback will be released when your teacher closes the window.",
      );
    } finally {
      submitting.current = false;
    }
  }, [assessment, current, answers, questionStart, data, api]);

  // Keyboard shortcuts for the assessment runner.
  useEffect(() => {
    if (!assessment) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Respect native keyboard activation and navigation inside controls.
      if (modal || busy || submitting.current || e.defaultPrevented || e.repeat ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
      if (e.target instanceof Element && e.target.closest(
        "input, select, textarea, button, a[href], summary, [contenteditable]:not([contenteditable='false']), [role='button'], [role='textbox'], [role='radio'], [role='checkbox'], [role='switch'], [role='slider'], [role='combobox'], [role='menuitem'], [role='tab']"
      )) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (current > 0) {
          capture();
          setCurrent(current - 1);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (current < assessment.questions.length - 1) {
          const answered =
            answers[assessment.questions[current].id]?.answer &&
            answers[assessment.questions[current].id]?.confidence != null;
          if (answered) {
            capture();
            setCurrent(current + 1);
          }
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (current === assessment.questions.length - 1) {
          const allAnswered = assessment.questions.every(
            (q: R) =>
              answers[q.id]?.answer && answers[q.id]?.confidence != null,
          );
          if (allAnswered) {
            safe(submit);
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [assessment, current, answers, modal, busy, capture, submit]);
  const alerts = (
    <>
      {error && (
        <div className="alert error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="alert success" role="status">
          {notice}
          <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
  if (view === "demo" && !data?.user) return <Landing go={go}>{alerts}<h2>Synthetic testing workspace</h2><p>This explicit demo uses fictional quadratic assessment data.</p><button className="button" onClick={() => safe(demo)} disabled={busy}>Open a synthetic demo</button></Landing>;
  if (view === "home" && !data?.user)
    return (
      <>
        {alerts}
        <Landing go={go}>
          <EvidenceWalkthrough />
          <CheckWizard authenticated={false} data={{ classes: [] }} api={api} busy={busy} initialDraft={guestDraft} onDraftChange={setGuestDraft} onAssigned={async () => {}}
            authentication={<section id="teacher-auth" className="inline-auth" aria-labelledby="teacher-auth-title"><h3 id="teacher-auth-title">Sign in to save and publish</h3><p className="fine">You can draft here first. Signing in connects your draft to your teacher account; creating a class and assigning remain separate actions.</p><form onSubmit={(e) => safe(() => login(e))}>
              <Field label="Email or existing username"><input required name="username" autoComplete="username" minLength={3} maxLength={254} /></Field>
              <Field label="Password"><input required name="password" type="password" autoComplete="current-password" /></Field>
              <button className="button" disabled={busy}>Sign in</button>
              <button type="button" className="text-button" onClick={() => go("register")}>Create teacher account</button>
            </form></section>}
          />
        </Landing>
      </>
    );
  if (["login", "register", "join"].includes(view))
    return (
      <>
        <header className="public-nav">
          <Logo />
          <button className="text-button" onClick={() => go("home")}>
            Back to home
          </button>
        </header>
        <main className="auth-layout">
          <aside>
            <div className="eyebrow">WELCOME TO LEARNPROOF</div>
            <h1>
              {view === "join"
                ? "A little practice.\nA clearer picture."
                : "Understanding,\nmade visible."}
            </h1>
            <p>
              {view === "join"
                ? "Use the participant details your teacher gave you. Your name and personal account aren’t needed."
                : "Create your class, write questions for your subject, and check what students retain."}
            </p>
            <div className="auth-art">
              <div className="orbit">
                <Check size={42} />
              </div>
              <span>Check → Learn → Retrieve → Retain</span>
            </div>
          </aside>
          <section className="auth-card">
            {alerts}
            <h2>
              {view === "join"
                ? "Join your session"
                : view === "register"
                  ? "Create your teacher account"
                  : "Welcome back"}
            </h2>
            <p className="muted">
              {view === "join"
                ? "No personal account. Just your learning."
                : "Start with your email. No school invitation needed."}
            </p>
            {view === "join" ? (
              <>
                <ClassJoin
                  api={api}
                  busy={busy}
                  onJoined={async () => {
                    setSid("");
                    await load("");
                    go("student");
                  }}
                />
                <details>
                  <summary>Have an existing session ID and access key?</summary>{" "}
                  <form onSubmit={(e) => safe(() => join(e))}>
                    <Field label="Session code">
                      <input
                        name="code"
                        required
                        maxLength={20}
                        placeholder="From your teacher"
                      />
                    </Field>
                    <Field label="Participant ID">
                      <input
                        name="participant"
                        required
                        maxLength={20}
                        placeholder="e.g. P001"
                      />
                    </Field>
                    <Field label="Private access key">
                      <input
                        name="pin"
                        required
                        maxLength={30}
                        type="password"
                        autoComplete="off"
                      />
                    </Field>
                    <button className="button full" disabled={busy}>
                      Join learning session <ArrowRight size={17} />
                    </button>
                    <p className="fine">
                      Keep your access key private. It protects your learning
                      record.
                    </p>
                  </form>
                </details>
              </>
            ) : (
              <form onSubmit={(e) => safe(() => login(e, view === "register"))}>
                <Field
                  label={
                    view === "register"
                      ? "Email address"
                      : "Email or existing username"
                  }
                >
                  <input
                    required
                    name="username"
                    type={view === "register" ? "email" : "text"}
                    autoComplete="username"
                    minLength={3}
                    maxLength={254}
                  />
                </Field>
                <Field label="Password">
                  <input
                    required
                    name="password"
                    type="password"
                    minLength={view === "register" ? 12 : 1}
                    autoComplete={
                      view === "register" ? "new-password" : "current-password"
                    }
                  />
                </Field>
                {view === "register" && (
                  <>
                    <details>
                      <summary>Optional staff invitation</summary>
                      <Field label="School invitation">
                        <input name="invite" type="password" />
                      </Field>
                      <Field label="Role">
                        <select name="role">
                          <option value="teacher">Teacher</option>
                          <option value="researcher">Researcher</option>
                        </select>
                      </Field>
                      <p className="fine">
                        Researchers only see sessions explicitly shared with
                        their account.
                      </p>
                    </details>
                  </>
                )}
                <button className="button full" disabled={busy}>
                  {view === "register" ? "Create account" : "Sign in"}{" "}
                  <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  className="text-button full"
                  onClick={() => go(view === "register" ? "login" : "register")}
                >
                  {view === "register"
                    ? "Already have an account? Sign in"
                    : "New here? Create a teacher account"}
                </button>
              </form>
            )}
          </section>
        </main>
      </>
    );
  return (
    <div className="app-layout">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <Logo />
        <div className="workspace-label">
          {student
            ? "STUDENT WORKSPACE"
            : data?.user?.role === "researcher"
              ? "RESEARCH WORKSPACE"
              : "TEACHER WORKSPACE"}
        </div>
        <nav>
          {((student
            ? [
                [LayoutDashboard, "student", "Home"],
                [BookOpen, "learning", "My Learning"],
                [BarChart3, "progress", "Progress"],
              ]
            : data?.user?.role === "researcher"
              ? [
                  [FlaskConical, "research", "Research & impact"],
                  [BookOpen, "pilot", "Pilot / Demo"],
                ]
              : [
                  [Plus, "create-check", "Create Check"],
                  [Users, "classes", "Classes"],
                  [BookOpen, "teacher", "Assignments"],
                  [BarChart3, "evidence", "Learning Evidence"],
                  [BookOpen, "materials", "Materials"],
                  [Database, "guardian", "Database Guardian"],
                  [FlaskConical, "pilot", "Pilot / Demo"],
                ]
          ) as [typeof LayoutDashboard, string, string][]).filter(([, v]) => v !== "guardian" || data?.user?.guardianOwner === true).map(([Icon, v, label]) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => go(v)}
            >
              <Icon size={19} />
              {label}
              {view === v && <span />}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="small-symbol">↗</span>
          <h4>
            Better questions.
            <br />
            Lasting understanding.
          </h4>
          <p>A small check can point to the next meaningful step.</p>
          <a href="/pilot-guide.html" target="_blank">
            Pilot guide <ArrowUpRight size={14} />
          </a>
        </div>
        <div className="sidebar-bottom">
          <div className="avatar">{student ? "P" : "LP"}</div>
          <div>
            <strong>{data?.user?.name ?? "Guest"}</strong>
            <small>
              {student
                ? "Pseudonymous participant"
                : (data?.user?.role ?? "Please sign in")}
            </small>
          </div>
          <button
            title="Sign out"
            aria-label="Sign out"
            onClick={() =>
              safe(async () => {
                await api("logout", {}, false);
                setData(null);
                setSid("");
                go("home");
              })
            }
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar" role="banner">
          <button
            className="mobile-toggle"
            onClick={() => setMobile(!mobile)}
            aria-label="Toggle navigation"
          >
            <Menu size={20} />
          </button>
          <div>
            Workspace <ChevronRight size={13} />{" "}
            <strong>
              {view === "research"
                ? "Research & impact"
                : view === "assessments"
                  ? "Assessments"
                  : student
                    ? ((
                        {
                          student: "Home",
                          learning: "My Learning",
                          progress: "Progress",
                        } as R
                      )[view] ?? "Home")
                    : ((
                        {
                          teacher: "Assignments",
                          assignments: "Assignments",
                          evidence: "Learning Evidence",
                          materials: "Materials",
                          guardian: "Database Guardian",
                          pilot: "Pilot / Demo",
                          classes: "Classes",
                          insights: "Insights",
                          settings: "Settings",
                        } as R
                      )[view] ?? "Home")}
            </strong>
          </div>
          <div>
            <span className="privacy-indicator">
              <LockKeyhole size={13} /> Private workspace
            </span>
            <span className="top-avatar">{student ? "P" : "LP"}</span>
          </div>
        </header>
        {!!(data?.user?.synthetic || s?.synthetic) && (
          <div
            className="demo-banner"
            role="region"
            aria-label="Synthetic demonstration notice"
          >
            <FlaskConical size={16} />
            <strong>Synthetic validation data</strong>
            <span>
              Illustrative records only. No evidence of learning impact.
            </span>
            {!student && credentials && (
              <button
                onClick={() =>
                  safe(async () => {
                    await api(
                      "demo-student",
                      { participantId: credentials.id },
                      false,
                    );
                    setSid("");
                    await load("");
                    go("student");
                  })
                }
              >
                Try as student <ArrowRight size={13} />
              </button>
            )}
            {student && data.demoReturnAvailable && (
              <button
                onClick={() =>
                  safe(async () => {
                    await api("demo-return", {}, false);
                    setSid("");
                    await load("");
                    go("teacher");
                  })
                }
              >
                Return to teacher <ArrowRight size={13} />
              </button>
            )}
          </div>
        )}
        <main className="workspace">
          {alerts}
          {!data?.user ? (
            <div className="card">
              <Empty
                text={
                  data
                    ? "Sign in or join a session to open your workspace."
                    : "Loading your workspace…"
                }
              />
              <button className="button" onClick={() => go("login")}>
                Sign in
              </button>
            </div>
          ) : student && data.pilot ? (
            <PilotStudent pilot={data.pilot} api={api} />
          ) : student ? (
            <>
              {assessment ? (
                <section className="card assessment-card">
                  <div className="card-header">
                    <div>
                      <div className="eyebrow">
                        {stageName[assessment.stage]} ·{" "}
                        {data.session.mode === "supervised"
                          ? "TEACHER-SUPERVISED"
                          : "UNSUPERVISED SELF-CHECK"}
                      </div>
                      <h1 className="assessment-title">
                        Take a moment. Think it through.
                      </h1>
                    </div>
                    <Chip>
                      {current + 1} of {assessment.questions.length}
                    </Chip>
                  </div>
                  <p className="fine">
                    Use your own understanding. No hints during this check.
                    Window closes {date(assessment.windowEnds)}.
                  </p>
                  <p className="fine" role="status">
                    {draftStatus}
                  </p>
                  <progress
                    value={current + 1}
                    max={assessment.questions.length}
                  />
                  <h2 className="question">
                    {assessment.questions[current].prompt}
                  </h2>
                  <p className="muted">
                    {assessment.questions[current].formats}
                  </p>
                  <Field label="Your answer">
                    {assessment.questions[current].kind === "choice" ? (
                      <select
                        value={
                          answers[assessment.questions[current].id]?.answer ??
                          ""
                        }
                        onChange={(e) =>
                          setAnswers((a) => ({
                            ...a,
                            [assessment.questions[current].id]: {
                              ...a[assessment.questions[current].id],
                              answer: e.target.value,
                            },
                          }))
                        }
                      >
                        <option value="">Select an answer</option>
                        {assessment.questions[current].options.map(
                          (o: string) => (
                            <option key={o} value={o[0]}>
                              {o}
                            </option>
                          ),
                        )}
                      </select>
                    ) : (
                      <input
                        autoComplete="off"
                        value={
                          answers[assessment.questions[current].id]?.answer ??
                          ""
                        }
                        onChange={(e) =>
                          setAnswers((a) => ({
                            ...a,
                            [assessment.questions[current].id]: {
                              ...a[assessment.questions[current].id],
                              answer: e.target.value,
                            },
                          }))
                        }
                        placeholder="Type your answer"
                      />
                    )}
                  </Field>
                  <div className="confidence">
                    <label htmlFor="confidence">
                      How confident are you?{" "}
                      <strong>
                        {answers[assessment.questions[current].id]
                          ?.confidence ?? "—"}
                        %
                      </strong>
                    </label>
                    <input
                      id="confidence"
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={
                        answers[assessment.questions[current].id]?.confidence ??
                        50
                      }
                      onChange={(e) =>
                        setAnswers((a) => ({
                          ...a,
                          [assessment.questions[current].id]: {
                            ...a[assessment.questions[current].id],
                            confidence: Number(e.target.value),
                          },
                        }))
                      }
                    />
                    <div>
                      <span>Not sure yet</span>
                      <span>Certain</span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() =>
                        setAnswers((a) => ({
                          ...a,
                          [assessment.questions[current].id]: {
                            ...a[assessment.questions[current].id],
                            confidence: 50,
                          },
                        }))
                      }
                    >
                      Set to 50%
                    </button>
                  </div>
                  <div className="button-row">
                    <button
                      className="button secondary"
                      disabled={!current}
                      onClick={() => {
                        capture();
                        setCurrent(current - 1);
                      }}
                    >
                      Previous
                    </button>
                    {current < assessment.questions.length - 1 ? (
                      <button
                        className="button"
                        disabled={
                          !answers[assessment.questions[current].id]?.answer ||
                          answers[assessment.questions[current].id]
                            ?.confidence === undefined
                        }
                        onClick={() => {
                          capture();
                          setCurrent(current + 1);
                        }}
                      >
                        Next question <ArrowRight size={16} />
                      </button>
                    ) : (
                      <button
                        className="button"
                        disabled={
                          busy ||
                          assessment.questions.some(
                            (q: R) =>
                              !answers[q.id]?.answer ||
                              answers[q.id]?.confidence == null,
                          )
                        }
                        onClick={() => safe(submit)}
                      >
                        Submit assessment <Check size={17} />
                      </button>
                    )}
                  </div>
                </section>
              ) : (
                <StudentWorkspace
                  data={data}
                  view={view}
                  api={api}
                  start={start}
                  learn={async () => {
                    await api("learning");
                    setModal("learning");
                  }}
                  practice={() => {
                    const q = data.practice?.find((q: R) => !q.done);
                    if (q) {
                      setDetail(q);
                      setPracticeResult(null);
                      setModal("practice");
                    } else {
                      setModal("learning");
                    }
                  }}
                />
              )}
            </>
          ) : data.user.role === "teacher" && view === "create-check" ? (
            <section className="teacher-builder"><h1>Create a class and retention test.</h1>
              <CheckWizard data={data} api={api} busy={busy} initialDraft={handoffDraft} onAssigned={async (id) => {
                setHandoffDraft(null); setGuestDraft(null);
                await select(id); go("classes");
                setNotice("Check assigned. Copy your class join link to invite students.");
              }} />
            </section>
          ) : data.user.guardianOwner === true && view === "guardian" ? (
            <GuardianDashboard api={api} />
          ) : [
              "assignments",
              "evidence",
              "materials",
              "pilot",
            ].includes(view) ? (
            <PilotWorkspace
              data={data}
              view={view === "teacher" ? "assignments" : view}
              api={api}
              select={select}
              legacy={() => setModal("create")}
              settings={() => go("settings")}
              openStudent={async (participantId) => {
                await api("demo-student", { participantId }, false);
                setSid("");
                await load("");
                go("student");
              }}
            />
          ) : data.user.role === "teacher" &&
            ["teacher", "classes", "insights", "settings"].includes(view) ? (
            <TeacherWorkspace
              data={data}
              view={view}
              api={api}
              go={go}
              select={select}
              create={() => go("create-check")}
              openParticipant={(p) => {
                setDetail(p);
                setModal("participant");
              }}
            />
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    {view === "research"
                      ? "MEASURE WHAT MATTERS"
                      : "THE LEARNING PICTURE"}
                  </div>
                  <h1>
                    {view === "research"
                      ? "Research & impact"
                      : view === "assessments"
                        ? "A thoughtful check. A useful signal."
                        : "A clearer view of learning."}
                  </h1>
                  <p>
                    {view === "research"
                      ? "Explore outcomes, participation, and the limits of the evidence."
                      : "See what’s understood, what needs attention, and what stays."}
                  </p>
                </div>
                {data.user.role === "teacher" && (
                  <button className="button" onClick={() => setModal("create")}>
                    <Plus size={17} /> New session
                  </button>
                )}
              </div>
              <div className="session-toolbar">
                <div className="session-select">
                  <label htmlFor="session-select">LEARNING SESSION</label>
                  <select
                    id="session-select"
                    value={sid}
                    onChange={(e) => safe(() => select(e.target.value))}
                  >
                    <option value="">Select a session</option>
                    {data.sessions.map((v: R) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                        {v.synthetic ? " · synthetic" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {s && (
                  <>
                    <Chip tone={s.mode === "supervised" ? "teal" : "amber"}>
                      {s.mode === "supervised"
                        ? "Supervised verification"
                        : "Unsupervised self-check"}
                    </Chip>
                    <a
                      className="button secondary small"
                      href={`/api/export?session=${sid}`}
                    >
                      <Download size={15} /> Export CSV
                    </a>
                  </>
                )}
              </div>
              {!s ? (
                <section className="card">
                  <div className="card-header">
                    <h2>Your learning sessions</h2>
                    <Users size={20} />
                  </div>
                  {!data.sessions.length ? (
                    <Empty
                      text={
                        data.user.role === "researcher"
                          ? "No sessions shared yet. Ask the owning teacher to grant your username access."
                          : "Create your first session to begin."
                      }
                    />
                  ) : (
                    <div className="sessions-list">
                      {data.sessions.map((session: R) => (
                        <button
                          key={session.id}
                          onClick={() => safe(() => select(session.id))}
                        >
                          <span className="session-icon">
                            <BookOpen size={22} />
                          </span>
                          <div>
                            <strong>{session.name}</strong>
                            <small>
                              {session.class_name} · {session.participants}{" "}
                              participants
                            </small>
                          </div>
                          {!!session.synthetic && <Chip>Synthetic</Chip>}
                          <ArrowRight size={18} />
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              ) : (
                <>
                  {view === "teacher" && (
                    <>
                      <div className="metric-grid">
                        <Metric
                          title="Active participants"
                          value={`${m.active}`}
                          note={`${data.participants.length} assigned to this session`}
                          icon={<Users size={20} />}
                        />
                        <Metric
                          title="Verification score"
                          value={fmt(m.stages[1].score, "%")}
                          note={`${m.stages[1].n} submitted assessments`}
                          icon={<Target size={20} />}
                        />
                        <Metric
                          title="Delayed retention"
                          value={fmt(m.stages[2].score, "%")}
                          note={`${m.stages[2].n} retention checks completed`}
                          icon={<Clock3 size={20} />}
                        />
                        <Metric
                          title="Completed cycles"
                          value={`${m.completed}/${data.participants.length}`}
                          note="Baseline → verification → retention"
                          icon={<CheckCircle2 size={20} />}
                        />
                      </div>
                      <div className="dashboard-grid">
                        <section className="card">
                          <div className="card-header">
                            <div>
                              <h2>What’s staying with students?</h2>
                              <p>
                                Independent performance across the learning
                                cycle
                              </p>
                            </div>
                            <Chip>
                              {s.short_form
                                ? "5-question form"
                                : "10-question form"}
                            </Chip>
                          </div>
                          <Chart stages={m.stages} />
                          <div className="chart-legend">
                            <span>
                              <i className="legend-dot" /> Class average
                            </span>
                            <span>Participants may differ between stages.</span>
                          </div>
                        </section>
                        <section className="card">
                          <div className="card-header">
                            <div>
                              <h2>Where to focus next</h2>
                              <p>
                                Concepts associated with incorrect responses
                              </p>
                            </div>
                            <Target size={20} />
                          </div>
                          {Object.entries(m.misconceptions as Record<string, number>).length ? (
                            Object.entries(m.misconceptions as Record<string, number>)
                              .sort((a, b) => b[1] - a[1])
                              .slice(0, 4)
                              .map(([name, n]) => (
                                <div className="misconception" key={name}>
                                  <div>
                                    <strong>{name}</strong>
                                    <span>{n} responses</span>
                                  </div>
                                  <div className="meter">
                                    <i
                                      style={{
                                        width: `${(n / Math.max(...(Object.values(m.misconceptions) as number[]))) * 100}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              ))
                          ) : (
                            <Empty text="Concept patterns appear after students submit." />
                          )}
                          <div className="recommendation">
                            <Sparkles size={18} />
                            <p>
                              {Object.keys(m.misconceptions).length
                                ? "Try a retrieval warm-up on the most frequent concept. Check students’ reasoning before drawing conclusions."
                                : "Open a baseline check to find your class’s starting point."}
                            </p>
                          </div>
                        </section>
                      </div>
                      <div className="dashboard-grid secondary-grid">
                        <section className="card">
                          <div className="card-header">
                            <h2>Session controls</h2>
                            <Chip
                              tone={s.stage === "closed" ? "neutral" : "teal"}
                            >
                              {s.stage === "closed"
                                ? "Window closed"
                                : `${stageName[s.stage]} open`}
                            </Chip>
                          </div>
                          <div className="access-code">
                            <div>
                              <small>SESSION ACCESS CODE</small>
                              <strong>{s.code}</strong>
                            </div>
                            <button
                              aria-label="Copy session code"
                              onClick={() =>
                                safe(async () => {
                                  await navigator.clipboard.writeText(s.code);
                                  setNotice("Session code copied.");
                                })
                              }
                            >
                              <Copy size={18} />
                            </button>
                          </div>
                          <p className="fine">
                            Expires {date(s.code_expires)}. Each student also
                            needs an assigned ID and private key.
                          </p>
                          <div className="button-row">
                            <button
                              className="button secondary small"
                              onClick={() => {
                                setRoster([]);
                                setModal("roster");
                              }}
                            >
                              <Users size={15} /> Add participants
                            </button>
                            <button
                              className="text-button"
                              onClick={() => go("assessments")}
                            >
                              Manage windows <ArrowRight size={15} />
                            </button>
                            <button
                              className="text-button"
                              onClick={() => safe(() => change("rotate"))}
                            >
                              Rotate code
                            </button>
                          </div>
                        </section>
                        <section className="card retention-card">
                          <span className="calendar-icon">
                            <CalendarDays size={26} />
                          </span>
                          <div>
                            <div className="eyebrow">PLAN FOR WHAT STAYS</div>
                            <h2>Come back in {s.delay_days} days.</h2>
                            <p>
                              Retention is scheduled from each student’s
                              verification submission. Open the delayed window
                              when they’re due.
                            </p>
                            <span className="fine">
                              Teacher-managed reminder · no automated emails
                            </span>
                            {!!s.synthetic && (
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() => safe(() => change("demo-due"))}
                              >
                                Make retention due now (synthetic only)
                              </button>
                            )}
                          </div>
                        </section>
                      </div>
                      <section className="card">
                        <div className="card-header">
                          <div>
                            <h2>Every learner, a next step</h2>
                            <p>Select a pseudonymous participant for details</p>
                          </div>
                          <span className="fine">
                            {m.reviewCompleted}/{data.participants.length}{" "}
                            reviews completed
                          </span>
                        </div>
                        <ParticipantTable
                          data={data}
                          onSelect={(p) => {
                            setDetail(p);
                            setModal("participant");
                          }}
                        />
                      </section>
                      {credentials && (
                        <section className="card demo-journey">
                          <div>
                            <Chip>Synthetic walkthrough</Chip>
                            <h3>Try it from the student’s side.</h3>
                            <p>
                              A separate, empty session is ready for your
                              answers.
                            </p>
                          </div>
                          <div className="button-row">
                            <button
                              className="button secondary"
                              onClick={() =>
                                safe(() => select(credentials.sessionId))
                              }
                            >
                              Open demo session
                            </button>
                            <button
                              className="button"
                              onClick={() =>
                                safe(async () => {
                                  await api(
                                    "demo-student",
                                    { participantId: credentials.id },
                                    false,
                                  );
                                  setSid("");
                                  await load("");
                                  go("student");
                                })
                              }
                            >
                              Try as student <ArrowRight size={16} />
                            </button>
                          </div>
                        </section>
                      )}
                    </>
                  )}
                  {view === "assessments" && (
                    <>
                      <section className="card">
                        <div className="card-header">
                          <div>
                            <h2>Quadratic equations & factorization</h2>
                            <p>
                              10 questions per form · 15 targeted practice
                              questions
                            </p>
                          </div>
                          <Chip tone={s.approved ? "teal" : "amber"}>
                            {s.approved
                              ? "Teacher approved"
                              : "Validation required"}
                          </Chip>
                        </div>
                        <div className="inline-note">
                          <ShieldCheck size={20} />
                          <p>
                            Generated drafts require teacher validation before
                            formal pilot use. Check accuracy, difficulty,
                            curriculum fit, and misconceptions. Editing
                            invalidates approval; content locks after an
                            assessment starts.
                          </p>
                        </div>
                        <div className="button-row">
                          <button
                            className="button"
                            disabled={busy || !!s.approved || !s.questions}
                            onClick={() => safe(() => change("approve"))}
                          >
                            <Check size={16} /> I have reviewed and approve this
                            set
                          </button>
                          <span className="fine">
                            {s.short_form
                              ? "First 5 matched questions · 3–5 minute target"
                              : "10 questions · allow 8–10 minutes"}
                          </span>
                        </div>
                      </section>
                      <section className="card">
                        <h2>Control independent assessment windows</h2>
                        <p className="muted">
                          Closing releases feedback. Released forms cannot be
                          reopened. Expired windows stop submissions but hold
                          feedback until you close them.
                        </p>
                        <div className="window-grid">
                          {["baseline", "immediate", "delayed"].map(
                            (stage, i) => (
                              <div key={stage}>
                                <span className="round-letter">{i + 1}</span>
                                <h3>{stageName[stage]}</h3>
                                <p>
                                  {s.release.includes(stage)
                                    ? "Closed · feedback released"
                                    : s.stage === stage
                                      ? `Open until ${date(s.window_ends)}`
                                      : "Waiting for teacher"}
                                </p>
                                <button
                                  className="button secondary small"
                                  disabled={
                                    busy ||
                                    !s.approved ||
                                    s.stage !== "closed" ||
                                    s.release.includes(stage)
                                  }
                                  onClick={() =>
                                    safe(() =>
                                      change("window", { stage, minutes: 20 }),
                                    )
                                  }
                                >
                                  Open for 20 minutes
                                </button>
                              </div>
                            ),
                          )}
                        </div>
                        <button
                          className="button"
                          disabled={busy || s.stage === "closed"}
                          onClick={() =>
                            safe(() => change("window", { stage: "closed" }))
                          }
                        >
                          Close window & release feedback{" "}
                          <LockKeyhole size={16} />
                        </button>
                      </section>
                      <section className="card">
                        <div className="card-header">
                          <h2>Question bank</h2>
                          <Chip tone="neutral">
                            Drafts → teacher validation
                          </Chip>
                        </div>
                        {s.questions ? (
                          ["baseline", "immediate", "delayed", "practice"].map(
                            (stage) => (
                              <details key={stage}>
                                <summary>
                                  {stageName[stage] ?? "Targeted practice"}{" "}
                                  <span>
                                    {
                                      s.questions.filter(
                                        (q: R) => q.stage === stage,
                                      ).length
                                    }{" "}
                                    questions
                                  </span>
                                </summary>
                                {s.questions
                                  .filter((q: R) => q.stage === stage)
                                  .map((q: R) => (
                                    <article
                                      className="question-bank-row"
                                      key={q.id}
                                    >
                                      <div>
                                        <small>
                                          {q.id} · DIFFICULTY {q.difficulty} ·{" "}
                                          {q.concept}
                                        </small>
                                        <h3>{q.prompt}</h3>
                                        <p>
                                          <strong>Answer:</strong> {q.answer} ·{" "}
                                          {q.explanation}
                                        </p>
                                        <p className="fine">
                                          {q.objective} · Accepted: {q.formats}
                                        </p>
                                        <p className="fine">
                                          Error patterns:{" "}
                                          {Object.entries(q.patterns)
                                            .map(([a, c]) => `${a} → ${c}`)
                                            .join("; ") ||
                                            "Unmatched errors flag the concept for review."}{" "}
                                          · Follow-up: {q.followUp.join(", ")}
                                        </p>
                                      </div>
                                      <button
                                        className="text-button"
                                        onClick={() => {
                                          setDetail(q);
                                          setModal("edit");
                                        }}
                                      >
                                        Edit
                                      </button>
                                    </article>
                                  ))}
                              </details>
                            ),
                          )
                        ) : (
                          <Empty text="Only the owning teacher can author questions." />
                        )}
                      </section>
                    </>
                  )}
                  {view === "research" && (
                    <>
                      <div className="research-disclaimer">
                        <FlaskConical size={22} />
                        <div>
                          <strong>
                            {s.synthetic
                              ? "Synthetic results. A demonstration of measurement."
                              : "Descriptive pilot results. Interpret with care."}
                          </strong>
                          <p>
                            Differences may reflect selection, baseline scores,
                            missing data, or other factors. This dashboard does
                            not estimate causal effects.
                          </p>
                        </div>
                      </div>
                      <div className="metric-grid">
                        <Metric
                          title="Completed cycles"
                          value={`${m.completed}`}
                          note={`Of ${data.participants.length} assigned participants`}
                          icon={<CheckCircle2 size={20} />}
                        />
                        <Metric
                          title="Confidence calibration"
                          value={fmt(m.brier)}
                          note="Brier score · lower is better"
                          icon={<Target size={20} />}
                        />
                        <Metric
                          title="Student satisfaction"
                          value={fmt(m.satisfaction, " / 5")}
                          note={`${m.satisfactionN} survey responses`}
                          icon={<Users size={20} />}
                        />
                        <Metric
                          title="Teacher time"
                          value={
                            s.setup_minutes === null
                              ? "—"
                              : `${s.setup_minutes + s.interpret_minutes} min`
                          }
                          note="Self-reported setup + interpretation"
                          icon={<Clock3 size={20} />}
                        />
                      </div>
                      <section className="card">
                        <div className="card-header">
                          <div>
                            <h2>Two conditions. The same learning question.</h2>
                            <p>
                              Baseline and follow-up scores on a 0–100 scale
                            </p>
                          </div>
                          <Chip>
                            {s.synthetic ? "Synthetic" : "Pilot"} data
                          </Chip>
                        </div>
                        <div className="table-scroll">
                          <table>
                            <thead>
                              <tr>
                                <th>Study condition</th>
                                <th>Assigned</th>
                                <th>Baseline</th>
                                <th>Immediate</th>
                                <th>Delayed</th>
                                <th>Paired change*</th>
                              </tr>
                            </thead>
                            <tbody>
                              {m.groups.map((g: R) => (
                                <tr key={g.group}>
                                  <td>
                                    <span
                                      className={`round-letter ${g.group === "B" ? "teal" : ""}`}
                                    >
                                      {g.group}
                                    </span>
                                    <strong>
                                      {g.group === "A"
                                        ? "Comparison"
                                        : "LearnProof"}
                                    </strong>
                                  </td>
                                  <td>{g.n}</td>
                                  {[
                                    "baseline",
                                    "immediate",
                                    "delayed",
                                    "gain",
                                  ].map((k) => (
                                    <td key={k}>
                                      <strong>
                                        {fmt(
                                          g[k].mean,
                                          k === "gain" ? " pp" : "%",
                                        )}
                                      </strong>
                                      <small>n = {g[k].n}</small>
                                      {g[k].ci && (
                                        <small>
                                          ≈95% CI{" "}
                                          {g[k].ci
                                            .map((v: number) => fmt(v))
                                            .join(" to ")}
                                        </small>
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="fine">
                          *Within-participant delayed minus baseline change.
                          This describes change from starting scores; it is not
                          ANCOVA or a causal adjustment. Approximate normal 95%
                          intervals are unstable for small samples, may exceed
                          score limits, and are omitted for n &lt; 2.
                        </p>
                        <div className="research-difference">
                          <div>
                            <strong>
                              Baseline-adjusted difference (B − A)
                            </strong>
                            <p className="fine">
                              OLS: delayed ~ baseline + condition · complete
                              pairs n = {m.adjusted.n} · SE {fmt(m.adjusted.se)}
                              <br />
                              {m.adjusted.reason ??
                                "Descriptive association; assumes a common linear baseline slope. Not a causal effect."}
                            </p>
                          </div>
                          <span>{fmt(m.adjusted.difference, " pp")}</span>
                        </div>
                        <div className="research-difference">
                          <strong>Delayed mean difference (B − A)</strong>
                          <span>
                            {m.groups.every((g: R) => g.delayed.mean !== null)
                              ? fmt(
                                  m.groups[1].delayed.mean -
                                    m.groups[0].delayed.mean,
                                  " pp",
                                )
                              : "Not available yet"}
                          </span>
                        </div>
                      </section>
                      <div className="dashboard-grid">
                        <section className="card">
                          <h2>Participation & missingness</h2>
                          {m.stages.map((a: R) => (
                            <div className="participation" key={a.stage}>
                              <div>
                                <strong>{stageName[a.stage]}</strong>
                                <span>
                                  {a.n}/{data.participants.length} ·{" "}
                                  {data.participants.length
                                    ? Math.round(
                                        (a.n / data.participants.length) * 100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                              <progress
                                max={Math.max(1, data.participants.length)}
                                value={a.n}
                              />
                            </div>
                          ))}
                          <p className="fine">
                            Missing checks and explicitly marked dropouts are
                            exported separately.
                          </p>
                        </section>
                        <section className="card">
                          <h2>Study allocation & access</h2>
                          <p>
                            Group A uses general review; Group B uses targeted
                            retrieval. Both have {s.review_minutes} minutes of
                            review.
                          </p>
                          <button
                            className="button secondary"
                            onClick={() => setModal("allocation")}
                          >
                            Review allocation <Users size={15} />
                          </button>
                          {data.user.role === "teacher" && (
                            <form
                              onSubmit={(e) => {
                                const f = fields(e);
                                safe(() => change("grant", f));
                              }}
                            >
                              <Field label="Grant access to a researcher username">
                                <input name="username" required />
                              </Field>
                              <button className="text-button" disabled={busy}>
                                Grant access <ArrowRight size={15} />
                              </button>
                            </form>
                          )}
                        </section>
                      </div>
                      {data.user.role === "teacher" && (
                        <section className="card">
                          <h2>Teacher evaluation</h2>
                          <form
                            className="evaluation-grid"
                            onSubmit={(e) => {
                              const f = fields(e);
                              safe(() =>
                                change("evaluation", {
                                  setupMinutes: Number(f.setupMinutes),
                                  interpretMinutes: Number(f.interpretMinutes),
                                  rating: Number(f.rating),
                                  feedback: f.feedback,
                                }),
                              );
                            }}
                          >
                            <Field label="Setup time (minutes)">
                              <input
                                type="number"
                                name="setupMinutes"
                                min="0"
                                max="600"
                                required
                                defaultValue={s.setup_minutes ?? ""}
                              />
                            </Field>
                            <Field label="Interpretation time (minutes)">
                              <input
                                type="number"
                                name="interpretMinutes"
                                min="0"
                                max="600"
                                required
                                defaultValue={s.interpret_minutes ?? ""}
                              />
                            </Field>
                            <Field label="Usefulness (1–5)">
                              <input
                                type="number"
                                name="rating"
                                min="1"
                                max="5"
                                required
                                defaultValue={s.teacher_rating ?? ""}
                              />
                            </Field>
                            <Field label="Feedback">
                              <input
                                name="feedback"
                                maxLength={2000}
                                defaultValue={s.teacher_feedback ?? ""}
                              />
                            </Field>
                            <button
                              className="button secondary"
                              disabled={busy}
                            >
                              Save evaluation
                            </button>
                          </form>
                        </section>
                      )}
                      <section className="card">
                        <h2>Export & data stewardship</h2>
                        <p>
                          CSV includes question-level responses, missing
                          assessments, confidence, timing, group, review
                          completion, surveys, and teacher workload. Keep
                          exports in approved storage.
                        </p>
                        <div className="button-row">
                          <a
                            className="button"
                            href={`/api/export?session=${sid}`}
                          >
                            <Download size={16} /> Download research CSV
                          </a>
                          {data.priority2 === true && <><a className="button secondary" href={`/api/export?session=${sid}&format=json`}>Download JSON</a>
                          <a className="button secondary" href={`/api/export?session=${sid}&format=pdf`}>Download summary PDF</a></>}
                          <button
                            className="text-button"
                            onClick={() => window.print()}
                          >
                            Print class summary
                          </button>
                          {data.user.role === "teacher" && (
                            <button
                              className="text-button danger"
                              onClick={() => setModal("delete")}
                            >
                              Delete session data
                            </button>
                          )}
                          <a
                            className="inline-link"
                            href="/pilot-guide.html"
                            target="_blank"
                          >
                            Protocol & dictionary <ArrowUpRight size={15} />
                          </a>
                        </div>
                      </section>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </main>
        <footer className="app-footer" role="contentinfo">
          <span>LearnProof · Prove learning. Not just answers.</span>
          <span>Learning signals, never punitive judgments.</span>
        </footer>
      </div>
      {s && m && (
        <section className="print-summary">
          <Logo />
          <h1>Class learning summary</h1>
          <h2>{s.name}</h2>
          <p>
            {s.class_name} ·{" "}
            {s.synthetic
              ? "SYNTHETIC DEMONSTRATION — NOT RESEARCH EVIDENCE"
              : s.school_approved
                ? "Authorized pilot data"
                : "Classroom learning data"}{" "}
            ·{" "}
            {s.mode === "supervised"
              ? "Supervised verification"
              : "Unsupervised self-check"}
          </p>
          <table>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Mean score</th>
                <th>Completed / assigned</th>
              </tr>
            </thead>
            <tbody>
              {m.stages.map((a: R) => (
                <tr key={a.stage}>
                  <td>{stageName[a.stage]}</td>
                  <td>{fmt(a.score, "%")}</td>
                  <td>
                    {a.n} / {data?.participants.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Completed cycles: {m.completed} · Review completion:{" "}
            {m.reviewCompleted} · Brier calibration: {fmt(m.brier)}
          </p>
          <h2>Concepts to revisit</h2>
          <ul>
            {Object.entries(m.misconceptions as Record<string, number>)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([concept, n]) => (
                <li key={concept}>
                  {concept}: {String(n)} incorrect responses
                </li>
              ))}
          </ul>
          <p>
            Suggested next step: a short retrieval warm-up on the most frequent
            concept, followed by a check of students’ explanations.
          </p>
          <h2>Study comparison</h2>
          <table>
            <thead>
              <tr>
                <th>Condition</th>
                <th>Assigned</th>
                <th>Delayed mean (n)</th>
                <th>Paired change</th>
              </tr>
            </thead>
            <tbody>
              {m.groups.map((g: R) => (
                <tr key={g.group}>
                  <td>
                    {g.group === "A"
                      ? "A · General review"
                      : "B · Targeted retrieval"}
                  </td>
                  <td>{g.n}</td>
                  <td>
                    {fmt(g.delayed.mean, "%")} ({g.delayed.n})
                  </td>
                  <td>{fmt(g.gain.mean, " pp")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Baseline-adjusted difference (B − A):{" "}
            {fmt(m.adjusted.difference, " pp")} · Complete pairs: {m.adjusted.n}
          </p>
          <p>
            Missing checks are not automatically dropouts. Short forms provide
            limited evidence. Group differences and adjustments are descriptive,
            not causal effects. Supervision is a recorded setting, not
            technological proof of independence.
          </p>
        </section>
      )}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal("")}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Session action"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="Close dialog"
              onClick={() => setModal("")}
            >
              <X size={22} />
            </button>
            {alerts}
            {modal === "create" && data && (
              <CheckWizard
                data={data}
                api={api}
                busy={busy}
                onAssigned={async (id) => {
                  setModal("");
                  await select(id);
                  go("classes");
                  setNotice(
                    "Check assigned. Copy your class join link to invite students.",
                  );
                }}
              />
            )}
            {modal === "roster" && (
              <>
                <h2>Assign participant access</h2>
                <p className="muted">
                  Share each ID and key privately. Keys are shown only here and
                  stored as hashes.
                </p>
                <form
                  onSubmit={(e) => {
                    const f = fields(e);
                    safe(async () => {
                      const r = await api("roster", {
                        sessionId: sid,
                        count: Number(f.count),
                        allocation: f.allocation,
                        randomApproved: f.randomApproved === "on",
                      });
                      setRoster(r.roster);
                    });
                  }}
                >
                  <Field label="Number of participants">
                    <input
                      name="count"
                      type="number"
                      min="1"
                      max="50"
                      defaultValue="1"
                      required
                    />
                  </Field>
                  <Field label="Study allocation">
                    <select name="allocation">
                      <option value="balanced">
                        Alternating A/B (nonrandom)
                      </option>
                      <option value="random">Randomized balanced A/B</option>
                      <option value="all-b">
                        All LearnProof (no comparison)
                      </option>
                    </select>
                  </Field>
                  <label className="checkbox">
                    <input type="checkbox" name="randomApproved" />
                    Random assignment is approved in our protocol.
                  </label>
                  <button className="button" disabled={busy}>
                    Generate private access keys
                  </button>
                </form>
                {data?.priority2 === true && <details>
                  <summary>Bulk import participants from CSV</summary>
                  <p className="fine">
                    CSV must have an <code>alias</code> column (3–30 letters,
                    numbers, underscores or hyphens). Each row creates a
                    participant with a private access key.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const csv = new FormData(form).get("csv") as string;
                      safe(async () => {
                        const r = await api("bulk-import-participants", {
                          sessionId: sid,
                          csv,
                        });
                        if (r.ok && r.imported) {
                          setRoster(r.imported);
                          setNotice(
                            `Imported ${r.count} participant(s) from CSV.`,
                          );
                          form.reset();
                        }
                      });
                    }}
                  >
                    <Field label="CSV file (alias column required)">
                      <textarea
                        name="csv"
                        rows={4}
                        placeholder="alias\nlearner01\nlearner02\nlearner03"
                        required
                      />
                    </Field>
                    <button className="button" disabled={busy}>
                      Import from CSV
                    </button>
                  </form>
                </details>}
                {roster.length > 0 && (
                  <>
                    <table>
                      <thead>
                        <tr>
                          <th>ID</th>
                          {roster.some((p) => p.alias) && <th>Anonymous alias</th>}
                          <th>Private access key</th>
                          <th>Group</th>
                        </tr>
                      </thead>
                      <tbody>
                        {roster.map((p) => (
                          <tr key={p.id}>
                            <td>{p.code}</td>
                            {roster.some((p) => p.alias) && <td>{p.alias ?? ""}</td>}
                            <td>
                              <code>{p.pin}</code>
                            </td>
                            <td>{p.group}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button
                      className="button secondary"
                      onClick={() => {
                        const blob = new Blob(
                          [
                            "participant_code,anonymous_alias,private_access_key,study_group\n" +
                              roster
                                .map((p) => `${p.code},${p.alias ?? ""},${p.pin},${p.group}`)
                                .join("\n"),
                          ],
                          { type: "text/csv" },
                        );
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(blob);
                        a.download = "private-participant-access.csv";
                        a.click();
                        URL.revokeObjectURL(a.href);
                      }}
                    >
                      Download private roster
                    </button>
                  </>
                )}
              </>
            )}
            {modal === "edit" && detail && (
              <>
                <h2>Edit {detail.id}</h2>
                <p className="fine">
                  Edits clear old error patterns and require reapproval.
                  Preserve comparable form difficulty.
                </p>
                <form
                  onSubmit={(e) => {
                    const f = fields(e);
                    safe(async () => {
                      await change("edit-question", {
                        ...f,
                        questionId: detail.id,
                        difficulty: Number(f.difficulty),
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Question">
                    <textarea
                      name="prompt"
                      required
                      defaultValue={detail.prompt}
                      maxLength={1000}
                    />
                  </Field>
                  <Field label="Correct answer">
                    <input
                      name="answer"
                      required
                      defaultValue={detail.answer}
                    />
                  </Field>
                  <Field label="Explanation">
                    <textarea
                      name="explanation"
                      required
                      defaultValue={detail.explanation}
                      maxLength={2000}
                    />
                  </Field>
                  <Field label="Learning objective">
                    <input
                      name="objective"
                      required
                      defaultValue={detail.objective}
                    />
                  </Field>
                  <Field label="Difficulty (1–3)">
                    <input
                      name="difficulty"
                      type="number"
                      min="1"
                      max="3"
                      defaultValue={detail.difficulty}
                      required
                    />
                  </Field>
                  <button className="button" disabled={busy}>
                    Save & require reapproval
                  </button>
                </form>
              </>
            )}
            {modal === "participant" && detail && (
              <>
                <div className="eyebrow">PSEUDONYMOUS RECORD</div>
                <h2>
                  {detail.code} <Chip>Group {detail.study_group}</Chip>
                </h2>
                <p>
                  {detail.review_completed
                    ? "Review completed"
                    : "Review not completed"}{" "}
                  · {detail.dropout ? "Marked dropout" : "Active enrollment"}
                </p>
                {data?.priority2 === true && data?.user.role === "teacher" && s?.workflow === "self-paced" && (
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    const multiplier = Number(new FormData(e.currentTarget).get("multiplier"));
                    safe(async () => {
                      await change("set-participant-accommodation", {participantId: detail.id, timeMultiplier: multiplier});
                      setDetail((old) => old ? {...old, time_multiplier: multiplier} : old);
                      setNotice("Extra time saved.");
                    });
                  }}>
                    <Field label="Assessment time multiplier"><input name="multiplier" type="number" min="1" max="3" step="0.25" defaultValue={detail.time_multiplier ?? 1} required /></Field>
                    <p className="fine">1 = standard time; 1.5 = 50% extra time for self-paced checks.</p>
                    <button className="button secondary" disabled={busy}>Save extra time</button>
                  </form>
                )}
                {detail.attempts.map((a: R) => (
                  <div className="check-row" key={a.stage}>
                    <strong>{stageName[a.stage]}</strong>
                    <span>
                      {a.submitted
                        ? fmt(a.score, "%")
                        : "Started · not submitted"}
                    </span>
                    <Chip tone="neutral">{a.mode}</Chip>
                    {a.retentionDue && (
                      <small>Retention due {date(a.retentionDue)}</small>
                    )}
                  </div>
                ))}
                {detail.responses.map((r: R) => (
                  <div className="report-row" key={r.id}>
                    <strong>
                      {stageName[r.stage]} · {r.concept}
                    </strong>
                    <p>
                      {r.correct ? "Correct" : "Needs review"} · {r.confidence}%
                      confidence · {r.classification}
                    </p>
                  </div>
                ))}
                <button
                  className="text-button danger"
                  onClick={() =>
                    safe(async () => {
                      await change("dropout", {
                        participantId: detail.id,
                        dropout: !detail.dropout,
                      });
                      setModal("");
                    })
                  }
                >
                  {detail.dropout
                    ? "Restore active enrollment"
                    : "Mark as dropout"}
                </button>
              </>
            )}
            {modal === "allocation" && (
              <>
                <h2>Study group allocation</h2>
                <p>Allocation locks when a participant starts an assessment.</p>
                {data?.participants.map((p: R) => (
                  <div className="check-row" key={p.id}>
                    <strong>{p.code}</strong>
                    <select
                      aria-label={`Group for ${p.code}`}
                      value={p.study_group}
                      disabled={!!p.attempts.length || busy}
                      onChange={(e) =>
                        safe(() =>
                          change("allocate", {
                            participantId: p.id,
                            group: e.target.value,
                          }),
                        )
                      }
                    >
                      <option value="A">A · Comparison</option>
                      <option value="B">B · LearnProof</option>
                    </select>
                  </div>
                ))}
              </>
            )}
            {modal === "delete" && (
              <>
                <h2>Delete this session permanently?</h2>
                <p>
                  This removes participant credentials, assessments, reviews,
                  and feedback. Download an approved export first if needed.
                </p>
                <form
                  onSubmit={(e) => {
                    const f = fields(e);
                    safe(async () => {
                      await api(
                        "delete",
                        { sessionId: sid, confirm: f.confirm },
                        false,
                      );
                      setSid("");
                      await load("");
                      setModal("");
                    });
                  }}
                >
                  <Field label={`Type “${s.name}” to confirm`}>
                    <input name="confirm" required />
                  </Field>
                  <button className="button destructive" disabled={busy}>
                    Permanently delete session
                  </button>
                </form>
              </>
            )}
            {modal === "learning" && (
              <>
                <div className="eyebrow">GUIDED STUDY</div>
                <h2>Review one idea at a time.</h2>
                <p>
                  Read a concept, look away, then explain the rule in your own
                  words. Use approved AI tools if assigned. No hints during
                  independent checks.
                </p>
                <div className="material-grid">
                  {Object.entries((data?.materials ?? {}) as Record<string, string>).map(([c, t]) => (
                    <article key={c}>
                      <h3>{c}</h3>
                      <p>{t}</p>
                      <small>
                        Can you make an example and explain why it works?
                      </small>
                    </article>
                  ))}
                </div>
              </>
            )}
            {modal === "practice" && detail && (
              <>
                <div className="eyebrow">RETRIEVE BEFORE REVEALING</div>
                <h2>{detail.concept}</h2>
                <h3 className="question">{detail.prompt}</h3>
                <p className="muted">{detail.formats}</p>
                <form
                  onSubmit={(e) => {
                    const f = fields(e);
                    safe(async () => {
                      const r = await api("practice", {
                        questionId: detail.id,
                        answer: f.answer,
                        confidence: Number(f.confidence),
                      });
                      setPracticeResult(r);
                    });
                  }}
                >
                  <Field label="Your answer">
                    {detail.kind === "choice" ? (
                      <select name="answer" required>
                        <option value="">Choose</option>
                        {detail.options.map((o: string) => (
                          <option key={o} value={o[0]}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input name="answer" required />
                    )}
                  </Field>
                  <Field label="Confidence (0–100%)">
                    <input
                      name="confidence"
                      type="number"
                      min="0"
                      max="100"
                      required
                    />
                  </Field>
                  <button className="button" disabled={busy}>
                    Retrieve & check <ArrowRight size={16} />
                  </button>
                </form>
                {practiceResult && (
                  <div className="practice-feedback">
                    <Chip tone={practiceResult.correct ? "teal" : "amber"}>
                      {practiceResult.correct
                        ? "You demonstrated this"
                        : "A useful gap to work on"}
                    </Chip>
                    <p>{practiceResult.explanation}</p>
                    <small>
                      Your first retrieval is recorded. Explain the steps, then
                      return later for an independent check.
                    </small>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
