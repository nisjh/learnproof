import {
  buildAssessment,
  assessmentItems,
  authoringDefaults,
} from "./assessment";
import { HttpError, hash, type Service } from "../service";
import {
  concepts,
  items,
  itemById as getItem,
  publicItem,
  misconceptions,
} from "./curriculum";
import { verify } from "./math";
import { decide, POLICY_VERSION } from "./policy";
import { inspectPdf } from "./materials";
import { csv, parseEvaluationCsv, dictionary } from "./csv";
import type { Attempt, TeacherReview, AdaptationDecision } from "./types";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;
const id = () => crypto.randomUUID(),
  now = () => Date.now();
function fail(message: string, status = 400): never {
  throw new HttpError(status, message);
}
const text = (v: unknown, max = 500) =>
  typeof v === "string" && v.trim() && v.trim().length <= max
    ? v.trim()
    : fail("Complete the required field within its length limit.");
const optional = (v: unknown, max = 1000) =>
  v == null || v === "" ? null : text(v, max);
const numeric = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max
    ? v
    : fail(`Enter a number from ${min} to ${max}.`);
const hypothesisIds = misconceptions.map((m) => m.id);
function parseHistory(rows: R[], reviews: R[], events: R[]) {
  const attempts: Attempt[] = rows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    answer: r.answer,
    confidence: r.confidence,
    verification: JSON.parse(r.verification),
    reasoning: r.reasoning,
    elapsedMs: r.elapsed_ms,
    hintCount: r.hint_count,
    created: r.created,
  }));
  const typedReviews: TeacherReview[] = reviews.map((r) => ({
    id: r.id,
    misconception: r.misconception,
    action: r.action,
    reason: r.reason,
    teacherId: r.teacher_id,
    created: r.created,
  }));
  return {
    attempts,
    reviews: typedReviews,
    events: events.map((e): R => ({ ...e, data: JSON.parse(e.data) })),
  };
}
export class PilotService {
  constructor(public core: Service) {}
  async audit(owner: string, entity: string, action: string) {
    await this.core.run(
      "INSERT INTO pilot_audit(id,owner,entity_id,action,created) VALUES(?,?,?,?,?)",
      id(),
      owner,
      entity,
      action,
      now(),
    );
  }
  async teacher(who: R | null) {
    await this.core.staff(who);
    if (who!.role !== "teacher") fail("Teacher access required.", 403);
    return who!;
  }
  async material(who: R | null, mid: string) {
    await this.teacher(who);
    const m = await this.core.one(
      "SELECT * FROM pilot_materials WHERE id=? AND owner=?",
      mid,
      who!.user_id,
    );
    if (!m) fail("Material access denied.", 403);
    return m!;
  }
  async cohort(who: R | null, cid: string, write = false) {
    await this.core.staff(who);
    const c = await this.core.one(
      "SELECT * FROM pilot_cohorts WHERE id=?",
      cid,
    );
    if (
      !c ||
      (c.owner !== who!.user_id &&
        (write ||
          !(await this.core.one(
            "SELECT * FROM pilot_cohort_grants WHERE cohort_id=? AND user_id=?",
            cid,
            who!.user_id,
          ))))
    )
      fail("Cohort access denied.", 403);
    return c!;
  }
  async ensureRun(p: R) {
    const rid = id();
    await this.core.run(
      "INSERT OR IGNORE INTO pilot_runs(id,participant_id,session_id,created) VALUES(?,?,?,?)",
      rid,
      p.id,
      p.session_id,
      now(),
    );
    return (await this.core.one(
      "SELECT * FROM pilot_runs WHERE participant_id=?",
      p.id,
    ))!;
  }
  async history(run: R) {
    const [rows, reviews, events] = await Promise.all([
      this.core.all(
        "SELECT * FROM pilot_attempts WHERE run_id=? ORDER BY created,id",
        run.id,
      ),
      this.core.all(
        "SELECT * FROM pilot_reviews WHERE run_id=? ORDER BY created,id",
        run.id,
      ),
      this.core.all(
        "SELECT * FROM pilot_events WHERE run_id=? ORDER BY created,id",
        run.id,
      ),
    ]);
    return parseHistory(rows, reviews, events);
  }
  async current(run: R) {
    const session = (await this.core.one(
      "SELECT s.questions,a.policy_version FROM sessions s LEFT JOIN pilot_assignments a ON a.session_id=s.id WHERE s.id=?",
      run.session_id,
    ))!;
    const bank = assessmentItems(session as { questions: string });
    const h = await this.history(run),
      decision = decide(
        h.attempts,
        h.reviews,
        bank,
        session.policy_version !== "pilot-2027.1",
      ),
      sequence = h.attempts.length + h.reviews.length * 100;
    await this.core.run(
      "INSERT OR IGNORE INTO pilot_decisions(id,run_id,sequence,item_id,decision,created) VALUES(?,?,?,?,?,?)",
      id(),
      run.id,
      sequence,
      decision.itemId ?? null,
      JSON.stringify(decision),
      now(),
    );
    const saved = (await this.core.one(
      "SELECT * FROM pilot_decisions WHERE run_id=? AND sequence=?",
      run.id,
      sequence,
    ))!;
    return {
      ...h,
      bank,
      saved,
      decision: JSON.parse(saved.decision) as AdaptationDecision,
    };
  }
  async studentState(who: R | null) {
    const { p, s } = await this.core.student(who);
    if (s.workflow !== "adaptive") fail("Open a pilot assignment first.");
    const run = await this.ensureRun(p),
      h = await this.current(run),
      assignment = await this.core.one(
        "SELECT * FROM pilot_assignments WHERE session_id=?",
        s.id,
      );
    const itemById = (id: string) => getItem(id, h.bank);
    return {
      runId: run.id,
      sessionId: s.id,
      title: s.name,
      synthetic: !!s.synthetic,
      mode: s.mode,
      objective: assignment!.objective,
      concepts: JSON.parse(assignment!.concepts),
      decision: {
        kind: h.decision.kind,
        reason: h.decision.reason,
        mastery: h.decision.mastery,
      },
      decisionId: h.saved.id,
      current: h.decision.itemId
        ? publicItem(itemById(h.decision.itemId))
        : null,
      hints: h.events
        .filter((e) => e.kind === "hint" && e.item_id === h.decision.itemId)
        .map((e) => e.data.text),
      attempts: h.attempts.map((a) => ({
        ...a,
        item: publicItem(itemById(a.itemId)),
        explanation: itemById(a.itemId).explanation,
        expected: itemById(a.itemId).answer,
      })),
      events: h.events,
      policyVersion: POLICY_VERSION,
    };
  }
  async evidence(who: R | null, sid: string) {
    const s = await this.core.session(sid, who);
    if (s.workflow !== "adaptive") fail("Select a pilot assignment.");
    const runs = await this.core.all(
      "SELECT r.*,p.code FROM pilot_runs r JOIN participants p ON p.id=r.participant_id WHERE r.session_id=? ORDER BY p.code",
      sid,
    );
    // Read the whole authorized assessment in a bounded number of queries.
    // Per-learner queries exceeded D1's free invocation limit for ordinary classes.
    const [assignment, attempts, reviews, events, decisions] =
      await Promise.all([
        this.core.one(
          "SELECT * FROM pilot_assignments WHERE session_id=?",
          sid,
        ),
        this.core.all(
          "SELECT a.* FROM pilot_attempts a JOIN pilot_runs r ON r.id=a.run_id WHERE r.session_id=? ORDER BY a.created,a.id",
          sid,
        ),
        this.core.all(
          "SELECT a.* FROM pilot_reviews a JOIN pilot_runs r ON r.id=a.run_id WHERE r.session_id=? ORDER BY a.created,a.id",
          sid,
        ),
        this.core.all(
          "SELECT a.* FROM pilot_events a JOIN pilot_runs r ON r.id=a.run_id WHERE r.session_id=? ORDER BY a.created,a.id",
          sid,
        ),
        this.core.all(
          "SELECT a.* FROM pilot_decisions a JOIN pilot_runs r ON r.id=a.run_id WHERE r.session_id=? ORDER BY a.created,a.sequence",
          sid,
        ),
      ]);
    const group = (rows: R[]) => {
      const grouped = new Map<string, R[]>();
      for (const row of rows) {
        const bucket = grouped.get(row.run_id) ?? [];
        bucket.push(row);
        grouped.set(row.run_id, bucket);
      }
      return grouped;
    };
    const [attemptGroups, reviewGroups, eventGroups, decisionGroups] = [
      attempts,
      reviews,
      events,
      decisions,
    ].map(group);
    const bank = assessmentItems(s as { questions: string });
    const itemById = (id: string) => getItem(id, bank);
    return {
      session: s,
      assignment,
      learners: runs.map((r) => {
        const h = parseHistory(
          attemptGroups.get(r.id) ?? [],
          reviewGroups.get(r.id) ?? [],
          eventGroups.get(r.id) ?? [],
        );
        const decisionHistory = (decisionGroups.get(r.id) ?? []).map((d) => ({
          ...d,
          sequence: d.sequence as number,
          decision: JSON.parse(d.decision) as AdaptationDecision,
        }));
        const sequence = h.attempts.length + h.reviews.length * 100;
        // Preserve issued decisions; project the same policy for unissued next steps.
        // Viewing evidence never needs to issue a new question or write a decision.
        const decision =
          decisionHistory.find((d) => d.sequence === sequence)?.decision ??
          decide(
            h.attempts,
            h.reviews,
            bank,
            assignment?.policy_version !== "pilot-2027.1",
          );
        const graded = h.attempts.filter(
          (a) =>
            itemById(a.itemId).phase === "diagnostic" &&
            a.verification.status !== "manual_review",
        );
        return {
          ...r,
          ...h,
          bank,
          decision,
          attempts: h.attempts.map((a) => ({
            ...a,
            item: publicItem(itemById(a.itemId)),
          })),
          diagnosticScore:
            graded.length === 4
              ? (100 *
                  graded.filter((a) => a.verification.status === "correct")
                    .length) /
                4
              : null,
          decisionHistory,
        };
      }),
    };
  }
  async workspace(who: R | null, sid?: string) {
    await this.core.staff(who);
    return {
      version: POLICY_VERSION,
      concepts,
      authoringDefaults,
      templates: who!.role === "teacher" ? items : items.map(publicItem),
      materials: await this.core.all(
        "SELECT id,name,size,extracted,extraction_status,concepts,objective,approved,created,expires FROM pilot_materials WHERE owner=? ORDER BY created DESC",
        who!.user_id,
      ),
      cohorts: await this.core.all(
        "SELECT DISTINCT c.* FROM pilot_cohorts c LEFT JOIN pilot_cohort_grants g ON g.cohort_id=c.id WHERE c.owner=? OR g.user_id=? ORDER BY c.created DESC",
        who!.user_id,
        who!.user_id,
      ),
      feedback: await this.core.all(
        "SELECT * FROM pilot_walkthroughs WHERE owner=? ORDER BY created DESC",
        who!.user_id,
      ),
      evidence: sid ? await this.evidence(who, sid) : null,
    };
  }
  async cleanupSession(sid: string) {
    const runs = await this.core.all(
      "SELECT id FROM pilot_runs WHERE session_id=?",
      sid,
    );
    const statements = runs.flatMap((r) =>
      [
        "pilot_attempts",
        "pilot_decisions",
        "pilot_events",
        "pilot_reviews",
      ].map((t) =>
        this.core.db.prepare(`DELETE FROM ${t} WHERE run_id=?`).bind(r.id),
      ),
    );
    statements.push(
      this.core.db
        .prepare("DELETE FROM pilot_runs WHERE session_id=?")
        .bind(sid),
      this.core.db
        .prepare("DELETE FROM pilot_assignments WHERE session_id=?")
        .bind(sid),
    );
    await this.core.db.batch(statements);
  }
  async act(req: Request, d: R, who: R | null): Promise<R> {
    const action = d.action;
    if (action === "pilot-demo") {
      const uid = id();
      await this.core.run(
        "INSERT INTO users(id,username,password,role,synthetic) VALUES(?,?,?,?,1)",
        uid,
        "pilot-demo-" + uid.slice(0, 8),
        "disabled",
        "teacher",
      );
      const cid = id();
      await this.core.run(
        "INSERT INTO classes(id,owner,name,join_code) VALUES(?,?,?,?)",
        cid,
        uid,
        "SYNTHETIC · factoring pilot",
        id().replaceAll("-", "").slice(0, 10).toUpperCase(),
      );
      return {
        cookie: await this.core.cookie(uid, null),
        demoStaff: await this.core.cookie(uid, null),
      };
    }
    if (action === "pilot-evidence-export") {
      const e = await this.evidence(who, text(d.sessionId));
      const itemById = (id: string) =>
        getItem(id, assessmentItems(e.session as { questions: string }));
      const rows =
        e.session.synthetic && d.includeSynthetic !== true
          ? []
          : e.learners.flatMap((l: R) =>
              l.attempts.map((a: Attempt) => ({
                participant_id: l.code,
                session_id: e.session.id,
                item_id: a.itemId,
                concept_id: itemById(a.itemId).concept,
                phase: itemById(a.itemId).phase,
                answer: a.answer,
                correctness: a.verification.status,
                confidence_before_feedback: a.confidence,
                hint_count: a.hintCount,
                elapsed_ms: a.elapsedMs,
                created_at: new Date(a.created).toISOString(),
                synthetic: e.session.synthetic,
                reassessment_conditions: e.session.mode,
                policy_version: POLICY_VERSION,
              })),
            );
      return {
        csv: csv(rows, [
          "participant_id",
          "session_id",
          "item_id",
          "concept_id",
          "phase",
          "answer",
          "correctness",
          "confidence_before_feedback",
          "hint_count",
          "elapsed_ms",
          "created_at",
          "synthetic",
          "reassessment_conditions",
          "policy_version",
        ]),
        excludedSynthetic: !!e.session.synthetic && d.includeSynthetic !== true,
      };
    }
    if (action === "pilot-state")
      return who?.participant_id
        ? this.studentState(who)
        : this.workspace(who, d.sessionId);
    if (action === "pilot-material-upload") {
      await this.teacher(who);
      if (
        (await this.core.one(
          "SELECT COUNT(*) n FROM pilot_materials WHERE owner=?",
          who!.user_id,
        ))!.n >= 20
      )
        fail(
          "This pilot account can store up to 20 PDFs. Delete an unused material first.",
        );
      let m;
      try {
        m = await inspectPdf(text(d.name, 100), d.base64);
      } catch (e) {
        fail((e as Error).message);
      }
      const mid = id();
      await this.core.run(
        "INSERT INTO pilot_materials(id,owner,name,data,size,extracted,extraction_status,concepts,approved,created,expires) VALUES(?,?,?,?,?,?,?,?,0,?,?)",
        mid,
        who!.user_id,
        m!.name,
        m!.base64,
        m!.size,
        m!.text,
        m!.extractionStatus,
        JSON.stringify(m!.suggestedConcepts),
        now(),
        now() + 90 * 86400000,
      );
      await this.audit(who!.user_id, mid, "material_uploaded");
      return { id: mid, ...m!, base64: undefined };
    }
    if (action === "pilot-material-review") {
      const m = await this.material(who, text(d.materialId));
      const chosen = this.validateConcepts(d.concepts);
      await this.core.run(
        "UPDATE pilot_materials SET objective=?,concepts=?,approved=1 WHERE id=?",
        text(d.objective),
        JSON.stringify(chosen),
        m.id,
      );
      await this.audit(who!.user_id, m.id, "material_approved");
      return { approved: true };
    }
    if (action === "pilot-material-download") {
      const m = await this.material(who, text(d.materialId));
      if (m.expires < now())
        fail(
          "This PDF has expired. Delete it or upload an approved current copy.",
        );
      return { name: m.name, base64: m.data };
    }
    if (action === "pilot-material-delete") {
      const m = await this.material(who, text(d.materialId));
      await this.core.db.batch([
        this.core.db
          .prepare(
            "UPDATE pilot_assignments SET material_id=NULL WHERE material_id=?",
          )
          .bind(m.id),
        this.core.db
          .prepare("DELETE FROM pilot_materials WHERE id=?")
          .bind(m.id),
      ]);
      await this.audit(who!.user_id, m.id, "material_deleted");
      return { deleted: true };
    }
    if (action === "pilot-assessment-preview") {
      await this.teacher(who);
      try {
        const questions = buildAssessment(d.itemConfig);
        return { questions, reviewHash: await hash(JSON.stringify(questions)) };
      } catch (e) {
        fail((e as Error).message);
      }
    }
    if (action === "pilot-assignment") {
      await this.teacher(who);
      if (d.reviewed !== true)
        fail("Review and approve all pilot items and scoring criteria first.");
      const selected = this.validateConcepts(d.concepts);
      if (selected.length !== concepts.length)
        fail("This pilot must cover all four prerequisite-linked objectives.");
      const objective = text(d.objective);
      let questions;
      try {
        questions = buildAssessment(d.itemConfig);
      } catch (e) {
        fail((e as Error).message);
      }
      if (
        d.itemConfig &&
        d.reviewHash !== (await hash(JSON.stringify(questions)))
      )
        fail("Preview and review the current questions before publishing.");
      let materialId: null | string = null;
      if (d.materialId) {
        const m = await this.material(who, text(d.materialId));
        if (!m.approved || m.expires < now())
          fail(
            "Review a current PDF and its objective mapping before assigning.",
          );
        materialId = m.id;
      }
      const sid = await this.core.createSession(who!, {
        classId: text(d.classId),
        name: text(d.name, 100),
        checkType: "pilot",
        synthetic: d.synthetic === true,
        mode: d.mode === "supervised" ? "supervised" : "unsupervised",
      });
      await this.core.db.batch([
        this.core.db
          .prepare(
            "UPDATE sessions SET workflow='adaptive',check_type='pilot',approved=1,objective=?,questions=? WHERE id=?",
          )
          .bind(objective, JSON.stringify(questions), sid),
        this.core.db
          .prepare(
            "INSERT INTO pilot_assignments(session_id,objective,concepts,material_id,policy_version,approved_at) VALUES(?,?,?,?,?,?)",
          )
          .bind(
            sid,
            objective,
            JSON.stringify(selected),
            materialId,
            POLICY_VERSION,
            now(),
          ),
      ]);
      await this.audit(who!.user_id, sid, "pilot_assigned");
      return { id: sid };
    }
    if (action === "pilot-fixtures") {
      const s = await this.core.session(text(d.sessionId), who, true);
      if (!who!.synthetic || !s.synthetic || s.workflow !== "adaptive")
        fail("Fixtures are restricted to your isolated synthetic pilot.", 403);
      if (
        await this.core.one(
          "SELECT id FROM pilot_runs WHERE session_id=?",
          s.id,
        )
      )
        fail(
          "Use a fresh synthetic assignment for the two-learner comparison.",
        );
      const classroom = (await this.core.one(
        "SELECT join_code FROM classes WHERE id=?",
        s.class_id,
      ))!;
      const bank = assessmentItems(s as { questions: string });
      const result = [];
      for (let i = 0; i < 2; i++) {
        const joined = await this.core.act(
          req,
          {
            action: "join-class",
            code: classroom.join_code,
            alias: `VALIDATION_${i}_${id().slice(0, 6)}`,
            password: id(),
            newMember: true,
          },
          null,
        );
        const studentRequest = new Request(req.url, {
          headers: { cookie: `lp=${joined.cookie}` },
        });
        await this.core.act(
          studentRequest,
          { action: "open-check", sessionId: s.id },
          await this.core.identity(studentRequest),
        );
        const student = (await this.core.identity(studentRequest))!;
        const { p } = await this.core.student(student);
        const scripted: R = {};
        for (const q of bank) {
          if (i === 0 && ["ds", "ps1"].includes(q.id))
            scripted[q.id] = q.answer.replace(
              /([+-])(\d+)/g,
              (_, sign, n) => (sign === "+" ? "-" : "+") + n,
            );
          if (i === 1 && ["dz", "pz1"].includes(q.id))
            scripted[q.id] = q.patternAnswer;
        }
        for (let step = 0; step < 16; step++) {
          const state = await this.studentState(student);
          if (!state.current) break;
          const item = getItem(state.current.id, bank);
          await this.act(
            studentRequest,
            {
              action: "pilot-answer",
              decisionId: state.decisionId,
              answer: (scripted as R)[item.id] ?? item.answer,
              confidence: step < 5 ? 85 : 70,
              reasoning:
                item.phase === "practice"
                  ? "I checked the coefficients or substituted each root."
                  : null,
            },
            student,
          );
        }
        result.push({ id: p.id, code: p.code });
      }
      return { learners: result };
    }
    if (action === "pilot-override") {
      const run = await this.core.one(
        "SELECT * FROM pilot_runs WHERE id=?",
        text(d.runId),
      );
      if (!run) fail("Learner record not found.", 404);
      await this.core.session(run.session_id, who, true);
      await this.teacher(who);
      if (
        !hypothesisIds.includes(d.misconception) ||
        !["approve", "reject", "override"].includes(d.reviewAction)
      )
        fail("Choose a valid hypothesis review.");
      if (
        (await this.core.one(
          "SELECT COUNT(*) n FROM pilot_reviews WHERE run_id=?",
          run.id,
        ))!.n >= 50
      )
        fail(
          "Review limit reached; export the audit history for staff review.",
        );
      await this.core.run(
        "INSERT INTO pilot_reviews(id,run_id,teacher_id,misconception,action,reason,created) VALUES(?,?,?,?,?,?,?)",
        id(),
        run.id,
        who!.user_id,
        d.misconception,
        d.reviewAction,
        text(d.reason),
        now(),
      );
      await this.audit(who!.user_id, run.id, "diagnosis_" + d.reviewAction);
      return { saved: true };
    }
    if (action === "pilot-delete-run") {
      const r = await this.core.one(
        "SELECT * FROM pilot_runs WHERE id=?",
        text(d.runId),
      );
      if (!r) fail("Record not found.", 404);
      await this.core.session(r.session_id, who, true);
      await this.teacher(who);
      if (d.confirm !== "DELETE") fail("Type DELETE to confirm.");
      await this.core.db.batch([
        ...[
          "pilot_attempts",
          "pilot_decisions",
          "pilot_events",
          "pilot_reviews",
        ].map((t) =>
          this.core.db.prepare(`DELETE FROM ${t} WHERE run_id=?`).bind(r.id),
        ),
        this.core.db.prepare("DELETE FROM pilot_runs WHERE id=?").bind(r.id),
      ]);
      await this.audit(who!.user_id, r.id, "learning_record_deleted");
      return { deleted: true };
    }
    if (
      action.startsWith("pilot-cohort") ||
      action.startsWith("pilot-evaluation") ||
      action === "pilot-dictionary"
    )
      return this.evaluation(d, who);
    if (action.startsWith("pilot-walkthrough")) {
      await this.teacher(who);
      if (action === "pilot-walkthrough-export") {
        let rows = await this.core.all(
          "SELECT * FROM pilot_walkthroughs WHERE owner=? ORDER BY created",
          who!.user_id,
        );
        if (d.external === true)
          rows = rows.filter((r) => r.external_consent === 1);
        return {
          csv: csv(
            rows.map((r) => ({
              task: r.task,
              completed: r.completed,
              duration_ms: r.duration_ms,
              confusion: r.confusion,
              comment: r.comment,
              suggestion: r.suggestion,
              version: r.version,
              date: new Date(r.created).toISOString(),
              external_consent: r.external_consent,
            })),
          ),
        };
      }
      if (
        typeof d.completed !== "boolean" ||
        typeof d.externalConsent !== "boolean"
      )
        fail("Record task completion and consent explicitly.");
      await this.core.run(
        "INSERT INTO pilot_walkthroughs(id,owner,task,completed,duration_ms,confusion,comment,suggestion,external_consent,version,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        id(),
        who!.user_id,
        text(d.task, 150),
        d.completed ? 1 : 0,
        d.durationMs == null ? null : numeric(d.durationMs, 0, 86400000),
        optional(d.confusion),
        optional(d.comment),
        optional(d.suggestion),
        d.externalConsent ? 1 : 0,
        POLICY_VERSION,
        now(),
      );
      return { saved: true };
    }
    const { p, s } = await this.core.student(who);
    if (s.workflow !== "adaptive") fail("Open a pilot assignment first.");
    const run = await this.ensureRun(p),
      h = await this.current(run);
    const itemById = (id: string) => getItem(id, h.bank);
    if (action === "pilot-hint") {
      if (d.decisionId !== h.saved.id)
        fail("This question has changed. Refresh your assignment.");
      const item = h.decision.itemId ? itemById(h.decision.itemId) : null;
      if (!item || item.phase !== "practice")
        fail(
          "Hints are only available during practice, not independent checks.",
        );
      const count = h.events.filter(
        (e) => e.kind === "hint" && e.item_id === item.id,
      ).length;
      if (count >= item.hints.length)
        fail(
          "All graduated hints have been shown. Try an answer or ask your teacher.",
        );
      await this.core.run(
        "INSERT OR IGNORE INTO pilot_events(id,run_id,item_id,kind,data,created) VALUES(?,?,?,?,?,?)",
        `${h.saved.id}-hint-${count}`,
        run.id,
        item.id,
        "hint",
        JSON.stringify({ level: count + 1, text: item.hints[count] }),
        now(),
      );
      return { hint: item.hints[count] };
    }
    if (action === "pilot-answer") {
      if (h.decision.kind !== "item" || d.decisionId !== h.saved.id)
        fail(
          "This question has changed or was already submitted. Refresh your assignment.",
        );
      const item = itemById(h.decision.itemId!),
        answer = text(d.answer, 200),
        confidence = numeric(d.confidence, 0, 100);
      if (!Number.isInteger(confidence))
        fail("Confidence must be a whole percentage.");
      const result = verify(item, answer),
        hintCount = h.events.filter(
          (e) => e.kind === "hint" && e.item_id === item.id,
        ).length;
      await this.core.run(
        "INSERT INTO pilot_attempts(id,run_id,decision_id,item_id,answer,confidence,verification,reasoning,elapsed_ms,hint_count,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        id(),
        run.id,
        h.saved.id,
        item.id,
        answer,
        confidence,
        JSON.stringify(result),
        optional(d.reasoning, 500),
        now() - h.saved.created,
        hintCount,
        now(),
      );
      return { verification: result, explanation: item.explanation };
    }
    if (action === "pilot-revise" || action === "pilot-reflect") {
      const attempt = h.attempts.find((a) => a.id === d.attemptId);
      if (!attempt) fail("This is not your submitted response.", 403);
      if (
        h.events.filter(
          (e) => e.item_id === attempt.itemId && e.kind !== "hint",
        ).length >= 6
      )
        fail(
          "Revision/reflection limit reached. Continue or discuss with your teacher.",
        );
      const content =
        action === "pilot-revise"
          ? {
              answer: text(d.answer, 200),
              verification: verify(
                itemById(attempt.itemId),
                text(d.answer, 200),
              ),
              confidence:
                d.confidence == null ? null : numeric(d.confidence, 0, 100),
              attemptId: attempt.id,
              assisted: true,
            }
          : {
              reflection: text(d.reflection, 500),
              prompt: "What did you realize after checking your answer?",
              attemptId: attempt.id,
            };
      await this.core.run(
        "INSERT INTO pilot_events(id,run_id,item_id,kind,data,created) VALUES(?,?,?,?,?,?)",
        id(),
        run.id,
        attempt.itemId,
        action === "pilot-revise" ? "revision" : "reflection",
        JSON.stringify(content),
        now(),
      );
      return { saved: true };
    }
    fail("Unknown pilot action.", 404);
  }
  validateConcepts(value: unknown) {
    if (
      !Array.isArray(value) ||
      !value.length ||
      value.some((v) => !concepts.some((c) => c.id === v))
    )
      fail(
        "Choose supported factoring/quadratic concepts; unsupported concepts require manual curriculum review.",
      );
    return [...new Set(value)];
  }
  async evaluation(d: R, who: R | null): Promise<R> {
    await this.core.staff(who);
    if (d.action === "pilot-dictionary") return { csv: dictionary };
    if (d.action === "pilot-cohort-create") {
      const cid = id();
      await this.core.run(
        "INSERT INTO pilot_cohorts(id,owner,name,synthetic,created) VALUES(?,?,?,?,?)",
        cid,
        who!.user_id,
        text(d.name, 100),
        who!.synthetic || d.synthetic === true ? 1 : 0,
        now(),
      );
      return { id: cid };
    }
    const c = await this.cohort(
      who,
      text(d.cohortId),
      !["pilot-evaluation-export", "pilot-evaluation-list"].includes(d.action),
    );
    if (d.action === "pilot-cohort-grant") {
      const u = await this.core.one(
        "SELECT id FROM users WHERE username=? AND role='researcher' AND synthetic=0",
        text(d.username, 254).toLowerCase(),
      );
      if (!u) fail("Researcher account not found.");
      await this.core.run(
        "INSERT OR IGNORE INTO pilot_cohort_grants(cohort_id,user_id) VALUES(?,?)",
        c.id,
        u.id,
      );
      await this.audit(who!.user_id, c.id, "cohort_researcher_granted");
      return { saved: true };
    }
    if (d.action === "pilot-cohort-delete") {
      if (d.confirm !== "DELETE") fail("Type DELETE to confirm.");
      await this.core.db.batch([
        this.core.db
          .prepare("DELETE FROM pilot_outcomes WHERE cohort_id=?")
          .bind(c.id),
        this.core.db
          .prepare("DELETE FROM pilot_cohort_grants WHERE cohort_id=?")
          .bind(c.id),
        this.core.db.prepare("DELETE FROM pilot_cohorts WHERE id=?").bind(c.id),
      ]);
      await this.audit(who!.user_id, c.id, "cohort_deleted");
      return { deleted: true };
    }
    if (d.action === "pilot-evaluation-import") {
      let rows: Record<string, string>[];
      try {
        rows = parseEvaluationCsv(text(d.csv, 64000));
      } catch (e) {
        fail((e as Error).message);
      }
      const aliases = new Set<string>();
      const parsed = rows!.map((r) => {
        if (
          !/^[A-Za-z0-9_-]{2,32}$/.test(r.participant_id) ||
          aliases.has(r.participant_id)
        )
          fail(
            "Use distinct pseudonymous IDs (2–32 letters, numbers, underscore or hyphen); do not enter names.",
          );
        aliases.add(r.participant_id);
        if (
          !["learnproof_adaptive", "google_forms_teacher_feedback"].includes(
            r.condition,
          )
        )
          fail("Choose a supported comparison condition.");
        if (!["true", "false", "1", "0"].includes(r.independent))
          fail("Record independent scoring as true or false.");
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(r.assessment_date) ||
          !Number.isFinite(Date.parse(r.assessment_date)) ||
          new Date(r.assessment_date).toISOString().slice(0, 10) !==
            r.assessment_date
        )
          fail("Enter an ISO assessment date.");
        const score = (v: string) =>
          v === ""
            ? null
            : /^(?:\d+(?:\.\d+)?)$/.test(v)
              ? numeric(Number(v), 0, 100)
              : fail("Scores must be numeric or blank for missing.");
        return [
          id(),
          c.id,
          r.participant_id,
          r.condition,
          score(r.baseline),
          score(r.post),
          score(r.delayed),
          ["true", "1"].includes(r.independent) ? 1 : 0,
          text(r.source, 200),
          r.assessment_date,
          now(),
        ];
      });
      await this.core.db.batch(
        parsed.map((values) =>
          this.core.db
            .prepare(
              "INSERT INTO pilot_outcomes(id,cohort_id,alias,condition,baseline,post,delayed,independent,source,assessment_date,created) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cohort_id,alias) DO UPDATE SET condition=excluded.condition,baseline=excluded.baseline,post=excluded.post,delayed=excluded.delayed,independent=excluded.independent,source=excluded.source,assessment_date=excluded.assessment_date,created=excluded.created",
            )
            .bind(...values),
        ),
      );
      await this.audit(who!.user_id, c.id, "external_outcomes_imported");
      return { imported: parsed.length };
    }
    const rows = await this.core.all(
      "SELECT * FROM pilot_outcomes WHERE cohort_id=? ORDER BY alias",
      c.id,
    );
    if (d.action === "pilot-evaluation-list") return { cohort: c, rows };
    if (d.action === "pilot-evaluation-export") {
      const included = c.synthetic && d.includeSynthetic !== true ? [] : rows;
      return {
        excludedSynthetic: c.synthetic && d.includeSynthetic !== true,
        csv: csv(
          included.map((r) => ({
            participant_id: r.alias,
            condition: r.condition,
            baseline: r.baseline,
            post: r.post,
            delayed: r.delayed,
            independent: r.independent,
            source: r.source,
            assessment_date: r.assessment_date,
            synthetic: c.synthetic,
            cohort_id: c.id,
            created_at: new Date(r.created).toISOString(),
          })),
          [
            "participant_id",
            "condition",
            "baseline",
            "post",
            "delayed",
            "independent",
            "source",
            "assessment_date",
            "synthetic",
            "cohort_id",
            "created_at",
          ],
        ),
      };
    }
    fail("Unknown evaluation action.");
  }
}
