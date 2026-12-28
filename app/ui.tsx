"use client";
import { useId, cloneElement, isValidElement, type ReactElement } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  BookOpen,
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
export function Empty({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="empty">
      <BookOpen size={28} />
      <p>{text}</p>
      {action && (
        <button className="button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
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
const team = [
  {
    name: "Jiwoo Hwang",
    role: "Founder & Product Lead",
    focus: "Strategy, product direction, partnerships, teacher pilots and competitions.",
    initials: "JH",
    lead: true,
  },
  {
    name: "Abhinav Kumar",
    role: "Software Engineer",
    focus: "Backend, database, architecture and core app features.",
    initials: "AK",
  },
  {
    name: "Shubhra Shukla",
    role: "Software Engineer",
    focus: "Full-stack feature development and testing.",
    initials: "SS",
  },
  {
    name: "Ryan Kuria",
    role: "AI & Learning Systems Engineer",
    focus: "AI tutoring, adaptive learning and assessment development.",
    initials: "RK",
  },
  {
    name: "Dhruv Reddy Challa",
    role: "Software Engineer",
    focus: "Prototype development, assessment workflows and testing.",
    initials: "DC",
  },
];

export function TeamSection() {
  return (
    <section className="team-section wrap" aria-labelledby="team-heading">
      <div className="team-heading">
        <div className="eyebrow">THE TEAM</div>
        <h2 id="team-heading">Meet the people building LearnProof.</h2>
        <p>
          A small team working across product, engineering and learning systems
          to make understanding visible in the classroom.
        </p>
      </div>
      <div className="team-grid">
        {team.map((member) => (
          <article
            className={`team-card${member.lead ? " lead" : ""}`}
            key={member.name}
          >
            <div className="team-avatar" aria-hidden="true">
              {member.initials}
            </div>
            <div className="team-card-body">
              <div className="team-card-head">
                <h3>{member.name}</h3>
                <span className="team-role">{member.role}</span>
              </div>
              <p>{member.focus}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
export function Landing({ go, children }: { go: (v: string) => void; children: React.ReactNode }) {
  return <>
    <aside aria-label="AIWISE organization and community">
      <a className="aiwise-banner" href="https://aiwise-network.vercel.app/">
        <span className="aiwise-banner-inner">
          <span className="aiwise-brand"><span className="aiwise-brand-mark" aria-hidden="true" /><span><strong>AIWISE</strong><span className="aiwise-brand-caption">Organization &amp; online community</span></span></span>
          <span className="aiwise-relationship">LearnProof <span aria-hidden="true">·</span> An AIWISE tool</span>
          <span className="aiwise-banner-link">Explore the community <ArrowUpRight size={17} aria-hidden="true" /></span>
        </span>
      </a>
    </aside>
    <header className="public-nav"><Logo /><div className="nav-actions">
      <button className="text-button" onClick={() => go("join")}>Student access</button>
      <a className="button small" href="#teacher-auth">Teacher sign in <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div></header>
    <main className="teacher-start wrap">
      <div className="eyebrow">YOUR CLASS · YOUR QUESTIONS</div>
      <h1>Create a class and retention test.</h1>
      <p>Start with what you teach. Write your questions, map evidence to the ideas students may need to revisit, and schedule a later check.</p>
      {children}
    </main>
    <TeamSection />
    <footer className="wrap footer"><Logo /><a href="https://aiwise-network.vercel.app/">An AIWISE tool · Explore the community</a><a href="/pilot-guide.html">Privacy &amp; pilot readiness</a></footer>
  </>;
}
