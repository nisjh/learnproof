"use client";
import { useId, useState, cloneElement, isValidElement, type ReactElement } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  BookOpen,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
export const fmt = (n: number | null | undefined, suffix = "") =>
  n === null || n === undefined ? "—" : `${Math.round(n * 100) / 100}${suffix}`;
export const stageName: Record<string, string> = {
  baseline: "Baseline",
  immediate: "Verification",
  delayed: "Retention",
};
export function Logo() {
  return (
    // A full navigation resets the app's in-memory workspace and session selection.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/" className="logo" aria-label="LearnProof home">
      <span className="logo-icon">
        <Check size={20} strokeWidth={3} />
      </span>
      Learn<span>Proof</span>
      <i>·</i>
    </a>
  );
}
export function Chip({
  children,
  tone = "blue",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`chip ${tone}`}>{children}</span>;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const labelId = useId();
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<Record<string, unknown>>, {
            "aria-labelledby": labelId,
          })
        : children}
    </label>
  );
}
export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <BookOpen size={28} />
      <p>{text}</p>
    </div>
  );
}
export function Chart({ stages }: { stages: R[] }) {
  return (
    <div
      className="chart"
      role="img"
      aria-label={stages
        .map(
          (s) =>
            `${stageName[s.stage]} ${s.score === null ? "no results" : Math.round(s.score) + " percent"}`,
        )
        .join(", ")}
    >
      <div className="chart-y">
        <span>100%</span>
        <span>50%</span>
        <span>0%</span>
      </div>
      <div className="chart-bars">
        {stages.map((s, i) => (
          <div className="chart-column" key={s.stage}>
            <strong>{fmt(s.score, "%")}</strong>
            <div
              className={`bar bar-${i}`}
              style={{ height: `${(s.score ?? 0) * 1.65}px` }}
            />
            <span>{stageName[s.stage]}</span>
            <small>{s.n !== undefined ? `${s.n} responses` : ""}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
export function Metric({
  title,
  value,
  note,
  icon,
}: {
  title: string;
  value: string;
  note: string;
  icon: React.ReactNode;
}) {
  return (
    <article className="metric card">
      <div>
        <span>{title}</span>
        {icon}
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </article>
  );
}
export function ParticipantTable({
  data,
  onSelect,
}: {
  data: R;
  onSelect: (p: R) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Participant</th>
            <th>Condition</th>
            <th>Baseline</th>
            <th>Verification</th>
            <th>Retention</th>
            <th>Review</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.participants.map((p: R) => (
            <tr key={p.id}>
              <td>
                <button
                  className="participant-link"
                  onClick={() => onSelect(p)}
                >
                  {p.code}
                </button>
              </td>
              <td>
                <Chip tone={p.study_group === "B" ? "teal" : "neutral"}>
                  {p.study_group === "B" ? "LearnProof" : "Comparison"}
                </Chip>
              </td>
              {["baseline", "immediate", "delayed"].map((stage) => (
                <td key={stage}>
                  {fmt(
                    p.attempts.find((a: R) => a.stage === stage && a.submitted)
                      ?.score,
                    "%",
                  )}
                </td>
              ))}
              <td>
                {p.review_completed ? (
                  <span className="status-done">
                    <CheckCircle2 size={14} /> Complete
                  </span>
                ) : (
                  <span className="muted">Pending</span>
                )}
              </td>
              <td>
                <button
                  aria-label={`View ${p.code}`}
                  onClick={() => onSelect(p)}
                >
                  <ChevronRight size={17} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!data.participants.length && (
        <Empty text="Add participants to see learning records." />
      )}
    </div>
  );
}
const starterQuestions = [
  {
    expression: "x² + 5x + 6", spoken: "x squared plus 5 x plus 6",
    hint: "Look for two numbers whose product is 6 and whose sum is 5.",
    choices: [
      { answer: "(x + 2)(x + 3)", correct: true, feedback: "Correct. 2 × 3 = 6 and 2 + 3 = 5. Expanding the brackets gives x² + 5x + 6." },
      { answer: "(x − 2)(x − 3)", correct: false, feedback: "Check the signs. These brackets give x² − 5x + 6. The constant is right, but the middle term needs to be +5x." },
      { answer: "(x + 1)(x + 6)", correct: false, feedback: "Check the middle term. 1 × 6 = 6, but 1 + 6 = 7. These brackets give x² + 7x + 6." },
      { answer: "(x + 2)(x − 3)", correct: false, feedback: "Check both terms. 2 × (−3) = −6 and 2 + (−3) = −1. These brackets give x² − x − 6." },
    ],
  },
  {
    expression: "x² − x − 12", spoken: "x squared minus x minus 12",
    hint: "The numbers must multiply to −12 and add to −1. They need opposite signs.",
    choices: [
      { answer: "(x − 3)(x + 4)", correct: false, feedback: "The product is −12, but −3 + 4 = +1. This gives +x in the middle; you need −x." },
      { answer: "(x − 4)(x + 3)", correct: true, feedback: "Correct. (−4) × 3 = −12 and −4 + 3 = −1. Expanding gives x² − x − 12." },
      { answer: "(x − 6)(x + 2)", correct: false, feedback: "The product is −12, but −6 + 2 = −4. These brackets give x² − 4x − 12." },
      { answer: "(x − 4)(x − 3)", correct: false, feedback: "Two negative numbers multiply to +12. You need −12, so the two signs must be different." },
    ],
  },
  {
    expression: "x² − 6x + 9", spoken: "x squared minus 6 x plus 9",
    hint: "Look for two numbers that multiply to 9 and add to −6. The same number can appear twice.",
    choices: [
      { answer: "(x + 3)(x + 3)", correct: false, feedback: "The constant is 9, but 3 + 3 = +6. The middle term needs to be −6x, so check the signs." },
      { answer: "(x − 1)(x − 9)", correct: false, feedback: "The product is 9, but −1 + (−9) = −10. You need a pair that adds to −6." },
      { answer: "(x − 3)(x − 3)", correct: true, feedback: "Correct. (−3) × (−3) = 9 and −3 + (−3) = −6. This is also written (x − 3)²." },
      { answer: "(x − 3)(x + 3)", correct: false, feedback: "These brackets give x² − 9: the x terms cancel. You need a −6x middle term and a +9 constant." },
    ],
  },
];

function FactoringStarter() {
  // Deliberately memory-only: no identity, storage, analytics, or API calls.
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const question = starterQuestions[index];
  const result = selected === null ? null : question.choices[selected];
  const next = () => {
    setIndex((index + 1) % starterQuestions.length);
    setSelected(null);
    setShowHint(false);
  };
  return (
    <section className="starter wrap" aria-labelledby="starter-heading">
      <div className="starter-intro">
        <div className="eyebrow">TRY IT NOW · NO SIGN-IN</div>
        <h1 id="starter-heading">Start with one quadratic.</h1>
        <p>Choose a factorisation. See why it works, or what to try next.</p>
      </div>
      <div className="starter-card">
        <div className="starter-topline"><span>FACTORING PRACTICE</span><span>Question {index + 1} of {starterQuestions.length}</span></div>
        <h2 className="starter-expression" aria-label={question.spoken}>{question.expression}</h2>
        <div className="starter-choices" role="group" aria-label="Choose the matching factorisation">
          {question.choices.map((choice, choiceIndex) => (
            <button key={choice.answer} className={`starter-choice${selected === choiceIndex ? choice.correct ? " is-correct" : " needs-review" : ""}`} aria-pressed={selected === choiceIndex} onClick={() => setSelected(choiceIndex)}>
              {choice.answer}
            </button>
          ))}
        </div>
        <div className="starter-feedback" role="status" aria-live="polite" aria-atomic="true">
          {result && <p className={result.correct ? "correct" : "review"}>{result.feedback}{!result.correct && " Try another pair."}</p>}
        </div>
        <div className="starter-actions">
          <button className="text-button" aria-expanded={showHint} aria-controls="starter-hint" onClick={() => setShowHint(!showHint)}>{showHint ? "Hide hint" : "Need a hint?"}</button>
          {result?.correct && <button className="button small" onClick={next}>{index === starterQuestions.length - 1 ? "Practice again" : "Next question"}<ArrowRight size={16} aria-hidden="true" /></button>}
        </div>
        <p id="starter-hint" className="starter-hint" hidden={!showHint}>{question.hint}</p>
        <p className="starter-privacy">Just a quick practice. Your choices stay on this page and disappear when you leave or reload.</p>
      </div>
    </section>
  );
}

export function Landing({
  go,
  demo,
  busy,
}: {
  go: (v: string) => void;
  demo: () => void;
  busy: boolean;
}) {
  return (
    <>
      <aside aria-label="AIWISE organization and community">
      <a className="aiwise-banner" href="https://aiwise-network.vercel.app/">
        <span className="aiwise-banner-inner">
          <span className="aiwise-brand">
            <span className="aiwise-brand-mark" aria-hidden="true" />
            <span>
              <strong>AIWISE</strong>
              <span className="aiwise-brand-caption">Organization &amp; online community</span>
            </span>
          </span>
          <span className="aiwise-relationship">LearnProof <span aria-hidden="true">·</span> An AIWISE tool</span>
          <span className="aiwise-banner-link">Explore the community <ArrowUpRight size={17} aria-hidden="true" /></span>
        </span>
      </a>
      </aside>
      <header className="public-nav">
        <Logo />
        <nav>
          <a href="#how">How it works</a>
          <a href="#research">Our approach</a>
          <a href="#pilot">For schools</a>
        </nav>
        <div className="nav-actions">
          <button className="text-button" onClick={() => go("join")}>
            Student access
          </button>
          <button className="button small" onClick={() => go("login")}>
            Teacher sign in <ArrowUpRight size={15} />
          </button>
        </div>
      </header>
      <main>
        <FactoringStarter />
        <section className="starter-paths wrap" aria-label="Continue with LearnProof">
          <div><strong>Joining a class?</strong><p>Open your teacher’s check with your class code.</p><button className="text-button" onClick={() => go("join")}>Enter class code <ArrowRight size={15} aria-hidden="true" /></button></div>
          <div><strong>Teaching with LearnProof?</strong><p>Create checks and review your class’s learning evidence.</p><button className="text-button" onClick={() => go("register")}>Create teacher account <ArrowRight size={15} aria-hidden="true" /></button><button className="text-button" onClick={demo} disabled={busy}>{busy ? "Preparing your workspace…" : "Explore Demo"}</button></div>
        </section>
        <div className="principles wrap">
          <span>Designed for Grades 9–12</span>
          <span>Factoring and quadratic equations</span>
          <span>Evidence before labels</span>
          <span>Pseudonymous by design</span>
        </div>
        <section className="wrap section" id="how">
          <div className="section-heading">
            <div>
              <div className="eyebrow">A SMALL CHECK. A CLEARER PICTURE.</div>
              <h2>From “I get it” to “I can do it.”</h2>
            </div>
            <p>
              A practical learning cycle that fits around the way you already
              teach.
            </p>
          </div>
          <div className="steps">
            {([
              [
                BookOpen,
                "01",
                "Check the starting point",
                "A short baseline pairs each answer with a confidence rating.",
              ],
              [
                Sparkles,
                "02",
                "Ask a confirming question",
                "One wrong answer is a clue. Follow-up questions help separate a pattern from a slip.",
              ],
              [
                Target,
                "03",
                "Retrieve. Reflect. Improve.",
                "Practice factor signs or zero-product reasoning with graduated hints and optional reflection.",
              ],
              [
                Clock3,
                "04",
                "Reassess independently",
                "Use unfamiliar questions without hints. Keep delayed external assessments separate.",
              ],
            ] as const).map(([Icon, n, t, d]) => (
              <article className="step" key={n}>
                <div className="step-top">
                  <Icon size={24} />
                  <span>{n}</span>
                </div>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="research-section" id="research">
          <div className="wrap research-grid">
            <div>
              <div className="eyebrow">EVIDENCE BEFORE CLAIMS</div>
              <h2>
                A learning question.
                <br />
                An honest way to test it.
              </h2>
              <p>
                Does evidence-driven adaptive practice improve independently assessed understanding compared with Google Forms practice and conventional teacher feedback? The pilot is designed to investigate this question.
              </p>
              <a
                className="inline-link"
                href="/pilot-guide.html"
                target="_blank"
              >
                Read the pilot protocol <ArrowUpRight size={17} />
              </a>
            </div>
            <div className="research-cards">
              <div>
                <span className="round-letter">A</span>
                <strong>Comparison</strong>
                <p>Google Forms practice + conventional teacher feedback</p>
              </div>
              <div>
                <span className="round-letter teal">B</span>
                <strong>LearnProof</strong>
                <p>Evidence-based diagnosis + targeted practice + reassessment</p>
              </div>
              <p className="research-footnote">
                Reviewed parallel forms and comparable practice time. Independent baseline, post-test and delayed assessments. Descriptive results are not causal proof.
              </p>
            </div>
          </div>
        </section>
        <section className="wrap section pilot" id="pilot">
          <div>
            <div className="eyebrow">START SMALL. LEARN TOGETHER.</div>
            <h2>A clearer view of your classroom.</h2>
            <p>
              Start with quadratic equations and factorization. Preview the
              complete workflow with synthetic data, then prepare a
              school-approved pilot.
            </p>
          </div>
          <button className="button" onClick={demo} disabled={busy}>
            Try the teacher workspace <ArrowRight size={17} />
          </button>
        </section>
        <section className="wrap aiwise-about" aria-labelledby="aiwise-heading">
          <div>
            <div className="eyebrow">PART OF AIWISE</div>
            <h2 id="aiwise-heading">A tool within a learning community.</h2>
            <p>
              LearnProof is an AIWISE tool for teacher-led assessment, targeted
              practice and review of learning evidence. AIWISE is a student-led
              organization and online community connecting students and educators
              through events, discussion and practical resources.
            </p>
            <p>
              Synthetic workflow tests demonstrate software behavior, not
              educational effectiveness. Classroom evaluation is still needed.
            </p>
          </div>
          <a className="inline-link" href="https://aiwise-network.vercel.app/">
            Explore the AIWISE community <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        </section>
        <section className="wrap limitations">
          <ShieldCheck size={22} />
          <p>
            Supervised verification uses your school’s existing procedures. Home
            self-checks are unverified; browser controls cannot establish that
            no AI was used. Question drafts require teacher validation.
            Synthetic examples do not establish effectiveness or institutional approval.
          </p>
        </section>
      </main>
      <footer className="wrap footer">
        <Logo />
        <span>A student-led venture · Diamond Challenge 2027<br /><a href="https://aiwise-network.vercel.app/">Part of AIWISE · Explore the community</a></span>
        <a href="/pilot-guide.html">Privacy & pilot readiness</a>
      </footer>
    </>
  );
}
