import { DbGuardian, isGuardianOwner } from "./db-guardian";
import {
  bank,
  score,
  publicQuestion,
  brier,
  mean,
  estimate,
  baselineAdjusted,
  materials,
  numberValue,
  type Question,
} from "./content";
// Legacy SQL/API projections vary by query; concrete scalar and decision types are narrowed at use sites.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function fail(message: string, status = 400): never {
  throw new HttpError(status, message);
}
const id = () => crypto.randomUUID();
const now = () => Date.now();
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const enc = new TextEncoder();
export async function hash(v: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(v))),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
async function password(v: string, salt = token()) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(v),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 100000,
      salt: enc.encode(salt),
    },
    key,
    256,
  );
  return (
    salt +
    ":" +
    Array.from(new Uint8Array(bits), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("")
  );
}
const txt = (x: unknown, max = 100) =>
  typeof x === "string" && x.trim().length > 0 && x.trim().length <= max
    ? x.trim()
    : fail("Please complete all required fields within the length limit.");
const int = (x: unknown, min: number, max: number) =>
  typeof x === "number" && Number.isInteger(x) && x >= min && x <= max
    ? x
    : fail(`Enter a whole number between ${min} and ${max}.`);
const pct = (a: Row[]) =>
  a.length ? (a.reduce((s, r) => s + r.correct, 0) / a.length) * 100 : 0;
export class Service {
  constructor(
    public db: D1Database,
    public config: {
      STAFF_INVITE?: string;
      GUARDIAN_OWNER_USER_ID?: string;
      AI_API_KEY?: string;
      AI_BASE_URL?: string;
      AI_MODEL?: string;
      AI_TIMEOUT_MS?: string | number;
    } = {},
  ) {}
  async one(sql: string, ...v: unknown[]): Promise<Row | null> {
    return this.db
      .prepare(sql)
      .bind(...v)
      .first();
  }
  async all(sql: string, ...v: unknown[]): Promise<Row[]> {
    return (
      await this.db
        .prepare(sql)
        .bind(...v)
        .all()
    ).results as Row[];
  }
  async run(sql: string, ...v: unknown[]) {
    return this.db
      .prepare(sql)
      .bind(...v)
      .run();
  }
  async limit(key: string, max: number) {
    const bucket = Math.floor(now() / 900000);
    const r = await this.one(
      "INSERT INTO limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count",
      `${key}:${bucket}`,
      now() + 900000,
    );
    if (!r || r.count > max)
      fail("Too many attempts. Please try again in 15 minutes.", 429);
  }
  async identity(req: Request) {
    const raw = req.headers.get("cookie")?.match(/(?:^|;\s*)lp=([^;]+)/)?.[1];
    if (!raw) return null;
    return this.one(
      "SELECT a.*,u.role,u.username,u.synthetic,u.id AS uid FROM auth a LEFT JOIN users u ON u.id=a.user_id WHERE a.token=? AND a.expires>?",
      await hash(raw),
      now(),
    );
  }
  async staff(who: Row | null) {
    if (!who?.user_id) fail("Please sign in as a staff member.", 401);
    return who!;
  }
  async session(sid: string, who: Row | null, write = false) {
    await this.staff(who);
    const s = await this.one(
      "SELECT s.*,c.name AS class_name FROM sessions s JOIN classes c ON c.id=s.class_id WHERE s.id=?",
      sid,
    );
    if (!s) fail("Session not found.", 404);
    if (
      s!.owner !== who!.user_id &&
      (write ||
        !(await this.one(
          "SELECT * FROM grants WHERE session_id=? AND user_id=?",
          sid,
          who!.user_id,
        )))
    )
      fail("You do not have access to this class.", 403);
    return s!;
  }
  async student(who: Row | null) {
    if (!who?.participant_id) fail("Join a learning session first.", 401);
    const p = await this.one(
      "SELECT * FROM participants WHERE id=?",
      who!.participant_id,
    );
    if (!p) fail("Participant not found.", 401);
    const s = await this.one(
      "SELECT * FROM sessions WHERE id=?",
      p!.session_id,
    );
    return { p: p!, s: s! };
  }
  async cookie(userId: string | null, participantId: string | null) {
    const raw = token();
    await this.run(
      "INSERT INTO auth(token,user_id,participant_id,expires) VALUES(?,?,?,?)",
      await hash(raw),
      userId,
      participantId,
      now() + 86400000,
    );
    return raw;
  }
  async createSession(who: Row, d: Row) {
    if (who.role !== "teacher") fail("Only teachers can create sessions.", 403);
    const synthetic = who.synthetic ? 1 : d.synthetic === true ? 1 : 0;
    if (!synthetic && !d.checkType && d.schoolApproved !== true)
      fail(
        "School authorization and consent/assent must be confirmed before a real pilot.",
      );
    let cid = d.classId;
    if (cid) {
      if (
        !(await this.one(
          "SELECT id FROM classes WHERE id=? AND owner=?",
          cid,
          who.user_id,
        ))
      )
        fail("Class access denied.", 403);
    } else {
      cid = id();
      await this.run(
        "INSERT INTO classes(id,owner,name,join_code) VALUES(?,?,?,?)",
        cid,
        who.user_id,
        txt(d.className),
        token().slice(0, 10).toUpperCase(),
      );
    }
    const sid = id(),
      code = token().slice(0, 10).toUpperCase();
    await this.run(
      "INSERT INTO sessions(id,owner,class_id,name,code,code_expires,mode,synthetic,school_approved,questions,delay_days,short_form,review_minutes,created,shuffle) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      sid,
      who.user_id,
      cid,
      txt(d.name),
      code,
      now() + 30 * 86400000,
      d.mode === "supervised" ? "supervised" : "unsupervised",
      synthetic,
      d.schoolApproved === true ? 1 : 0,
      JSON.stringify(bank),
      int(d.delayDays ?? 7, 1, 30),
      d.shortForm === false ? 0 : 1,
      int(d.reviewMinutes ?? 5, 1, 30),
      now(),
      d.shuffle === true ? 1 : 0,
    );
    return sid;
  }
  async roster(s: Row, count: number, allocation: string) {
    const existing = await this.one(
      "SELECT COUNT(*) AS n FROM participants WHERE session_id=?",
      s.id,
    );
    if (existing!.n + count > 150)
      fail("Pilot sessions are limited to 150 participants.");
    const out = [];
    const groups: string[] = Array.from({ length: count }, (_, i) =>
      i % 2 ? "B" : "A",
    );
    if (allocation === "random") {
      for (let i = groups.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
        [groups[i], groups[j]] = [groups[j], groups[i]];
      }
    }
    const entries = await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const pid = id(),
          pin = token().slice(0, 12).toUpperCase();
        return {
          id: pid,
          pin,
          code: `P${String(existing!.n + i + 1).padStart(3, "0")}`,
          group: allocation === "all-b" ? "B" : groups[i],
          pinHash: await hash(pin),
        };
      }),
    );
    // Batch writes keep roster creation to a bounded number of D1 statements.
    for (let start = 0; start < entries.length; start += 50) {
      const stamp = now();
      await this.db.batch(
        entries.slice(start, start + 50).map((entry) =>
          this.db
            .prepare(
              "INSERT INTO participants(id,session_id,code,pin_hash,study_group,created) VALUES(?,?,?,?,?,?)",
            )
            .bind(
              entry.id,
              s.id,
              entry.code,
              entry.pinHash,
              entry.group,
              stamp,
            ),
        ),
      );
    }
    for (const entry of entries)
      out.push({
        id: entry.id,
        code: entry.code,
        pin: entry.pin,
        group: entry.group,
      });
    return out;
  }
  questions(s: Row, stage: string): Question[] {
    const qs = (JSON.parse(s.questions) as Question[])
      .filter((q) => q.stage === stage)
      .slice(0, s.short_form && stage !== "practice" ? 5 : 10);
    if (s.shuffle) {
      for (let i = qs.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
        [qs[i], qs[j]] = [qs[j], qs[i]];
      }
    }
    return qs;
  }
  attemptQuestions(s: Row, attempt: Row): Question[] {
    const ids = JSON.parse(attempt.question_ids) as string[];
    const bank = JSON.parse(s.questions) as Question[];
    return ids.map((id) => bank.find((q) => q.id === id && q.stage === attempt.stage)).filter((q): q is Question => !!q);
  }
  async retentionQuestions(p: Row, s: Row): Promise<Question[]> {
    const candidates = this.questions(s, "delayed");
    if (!candidates.some((q) => q.retentionTargets !== undefined)) return candidates;
    const evidence = await this.all(
      "SELECT r.misconception FROM responses r JOIN attempts a ON a.id=r.attempt_id WHERE a.participant_id=? AND a.stage='immediate' AND a.submitted IS NOT NULL AND r.correct=0 AND r.classification='matched-pattern'",
      p.id,
    );
    const labels = new Set(evidence.map((r) => r.misconception));
    return candidates.filter((q) => !q.retentionTargets?.length || q.retentionTargets.some((label) => labels.has(label)));
  }
  learningMaterials(s: Row): Record<string, string> {
    const qs = JSON.parse(s.questions) as Question[];
    if (!qs.some((q) => q.teacherAuthored)) return materials;
    // Only completed baseline explanations; do not reveal future assessment keys.
    const result: Record<string, string> = Object.create(null);
    for (const q of qs.filter((q) => q.stage === "baseline"))
      result[q.concept] = [result[q.concept], q.explanation].filter(Boolean).join("\n\n");
    return result;
  }
  async practicePlan(p: Row, s: Row) {
    const rows = await this.all(
      "SELECT r.* FROM responses r JOIN attempts a ON a.id=r.attempt_id WHERE a.participant_id=? AND a.stage=? AND r.correct=0",
      p.id,
      "immediate",
    );
    const qs = (JSON.parse(s.questions) as Question[]).filter(
      (q) => q.stage === "practice",
    );
    const concepts = [...new Set(rows.flatMap((r) => qs.some((q) => q.teacherAuthored) ? [r.concept] : [r.misconception]))];
    const chosen = concepts.length
      ? qs.filter((q) => concepts.includes(q.concept)).slice(0, 5)
      : qs.slice(0, 3);
    return chosen;
  }
  async act(req: Request, d: Row, who: Row | null): Promise<Row> {
    const action = txt(d.action, 40);
    if (["login", "register", "join", "join-class", "demo", "pilot-demo"].includes(action))
      await this.limit(
        `auth:${req.headers.get("cf-connecting-ip") ?? "local"}`,
        500,
      );
    if (action.startsWith("pilot-")) { const {PilotService}=await import("./pilot/service");return new PilotService(this).act(req,d,who); }
    if (action.startsWith("db-guardian-")) {
      if (!isGuardianOwner(who, this.config.GUARDIAN_OWNER_USER_ID))
        return fail("Database Guardian is restricted to the configured owner.", 403);
      return new DbGuardian(this.db).handleAction(action, d, who!.uid);
    }
    if (action === "logout") {
      const raw = req.headers.get("cookie")?.match(/(?:^|;\s*)lp=([^;]+)/)?.[1];
      if (raw)
        await this.run("DELETE FROM auth WHERE token=?", await hash(raw));
      const backup = req.headers
        .get("cookie")
        ?.match(/(?:^|;\s*)lp_demo_staff=([^;]+)/)?.[1];
      if (backup)
        await this.run("DELETE FROM auth WHERE token=?", await hash(backup));
      return { logout: true };
    }
    if (action === "register") {
      const invited =
        !!this.config.STAFF_INVITE && d.invite === this.config.STAFF_INVITE;
      if (
        (d.invite && !invited) ||
        (d.role &&
          d.role !== "teacher" &&
          !(d.role === "researcher" && invited))
      )
        fail("A valid staff invitation is required for research access.", 403);
      const username = txt(d.username, 254).toLowerCase();
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username) &&
        !(invited && /^[a-z0-9_-]{3,40}$/.test(username))
      )
        fail(
          "Enter your email address. Existing invited usernames can still sign in.",
        );
      const pass = txt(d.password, 200);
      if (pass.length < 12) fail("Use a password of at least 12 characters.");
      if (await this.one("SELECT id FROM users WHERE username=?", username))
        fail("That username is already in use.");
      const uid = id();
      await this.run(
        "INSERT INTO users(id,username,password,role,synthetic) VALUES(?,?,?,?,0)",
        uid,
        username,
        await password(pass),
        d.role === "researcher" ? "researcher" : "teacher",
      );
      return { cookie: await this.cookie(uid, null) };
    }
    if (action === "login") {
      const username = txt(d.username, 254).toLowerCase();
      await this.limit(`user:${username}`, 10);
      const u = await this.one(
        "SELECT * FROM users WHERE username=? AND synthetic=0",
        username,
      );
      const actual = await password(
        txt(d.password, 200),
        u?.password.split(":")[0] ?? "dummy-salt",
      );
      if (!u || u.password !== actual)
        fail("Username or password is incorrect.", 401);
      return { cookie: await this.cookie(u.id, null) };
    }
    // No verified email delivery provider is configured. Never return password-reset
    // tokens to an unauthenticated caller, even in preview builds.
    if (action === "request-password-reset" || action === "reset-password")
      fail("Password recovery is not yet available. Contact your account administrator.", 503);
    if (action === "demo") {
      return this.demo();
    }
    if (action === "demo-return" || action === "demo-student") {
      const raw = req.headers
        .get("cookie")
        ?.match(/(?:^|;\s*)lp_demo_staff=([^;]+)/)?.[1];
      const owner = raw
        ? await this.one(
            "SELECT u.* FROM auth a JOIN users u ON u.id=a.user_id WHERE a.token=? AND a.expires>? AND u.synthetic=1",
            await hash(raw),
            now(),
          )
        : null;
      if (!owner) fail("Your synthetic teacher session has expired.", 403);
      if (action === "demo-return")
        return { cookie: await this.cookie(owner!.id, null) };
      const p = await this.one(
        "SELECT p.id FROM participants p JOIN sessions s ON s.id=p.session_id WHERE p.id=? AND s.owner=? AND s.synthetic=1",
        d.participantId,
        owner!.id,
      );
      if (!p) fail("Synthetic participant not found.", 403);
      return { cookie: await this.cookie(null, p!.id) };
    }
    if (action === "join") {
      const s = await this.one(
        "SELECT * FROM sessions WHERE code=? AND code_expires>?",
        txt(d.code, 20).toUpperCase(),
        now(),
      );
      if (!s) fail("The session code is invalid or expired.");
      const p = await this.one(
        "SELECT * FROM participants WHERE session_id=? AND code=? AND pin_hash=?",
        s.id,
        txt(d.participant, 20).toUpperCase(),
        await hash(txt(d.pin, 30).toUpperCase()),
      );
      if (!p) fail("Participant ID or private access key is incorrect.", 401);
      if (!s.synthetic && !s.school_approved)
        fail("This pilot has not been authorized.", 403);
      return { cookie: await this.cookie(null, p.id) };
    }
    if (
      [
        "create-class",
        "rename-class",
        "rotate-class",
        "templates",
        "assign",
      ].includes(action)
    ) {
      await this.staff(who);
      if (who!.role !== "teacher")
        fail("Only teachers can manage classes.", 403);
      if (action === "templates")
        return {
          authoringVersion: "generic-retention-v1",
          draft:
            (
              await this.one(
                "SELECT draft FROM teacher_drafts WHERE user_id=?",
                who!.user_id,
              )
            )?.draft ?? null,
          questions: bank,
          concepts: [...new Set(bank.map((q) => q.concept))],
        };
      if (action === "create-class") {
        const cid = id();
        await this.run(
          "INSERT INTO classes(id,owner,name,join_code) VALUES(?,?,?,?)",
          cid,
          who!.user_id,
          txt(d.name),
          token().slice(0, 10).toUpperCase(),
        );
        return { id: cid };
      }
      const c = await this.one(
        "SELECT * FROM classes WHERE id=? AND owner=?",
        txt(d.classId),
        who!.user_id,
      );
      if (!c) fail("Class access denied.", 403);
      if (action === "rename-class") {
        await this.run(
          "UPDATE classes SET name=? WHERE id=?",
          txt(d.name),
          c.id,
        );
        return {};
      }
      if (action === "rotate-class") {
        await this.run(
          "UPDATE classes SET join_code=? WHERE id=?",
          token().slice(0, 10).toUpperCase(),
          c.id,
        );
        return {};
      }
      if (!["quick", "independent", "full"].includes(d.checkType))
        fail("Choose a check type.");
      if (d.reviewed !== true)
        fail("Review the questions and scoring before assigning.");
      const { validateQuestions } = await import("./question-validation");
      let qs: Question[];
      try {
        qs = validateQuestions(d.questions, d.checkType);
      } catch (e) {
        fail((e as Error).message);
      }
      const due = d.dueAt ? int(d.dueAt, now(), now() + 365 * 86400000) : null;
      const minutes = int(d.timeLimit ?? 20, 5, 120);
      const setup = int(d.setupMs ?? 0, 0, 86400000) / 60000;
      const objective = txt(d.objective, 500);
      const sid = await this.createSession(who!, {
        ...d,
        shortForm: false,
        name: txt(d.name),
        reviewMinutes: d.reviewMinutes ?? 5,
      });
      await this.run(
        "UPDATE sessions SET check_type=?,workflow=?,objective=?,due_at=?,time_limit=?,resources=?,questions=?,approved=1,setup_minutes=? WHERE id=?",
        d.checkType,
        d.mode === "supervised" ? "guided" : "self-paced",
        objective,
        due,
        minutes,
        txt(
          d.resources ||
            "No outside help during checks; learning resources allowed between checks.",
          500,
        ),
        JSON.stringify(qs!),
        setup,
        sid,
      );
      return { id: sid, classCode: c.join_code };
    }
    if (action === "save-check-draft") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Teacher account required.", 403);
      if (d.draft === null) {
        await this.run(
          "DELETE FROM teacher_drafts WHERE user_id=?",
          who!.user_id,
        );
        return {};
      }
      if (
        !d.draft ||
        typeof d.draft !== "object" ||
        Array.isArray(d.draft) ||
        JSON.stringify(d.draft).length > 50000
      )
        fail("Invalid check draft.");
      await this.run(
        "INSERT INTO teacher_drafts(user_id,draft,updated) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET draft=excluded.draft,updated=excluded.updated",
        who!.user_id,
        JSON.stringify(d.draft),
        now(),
      );
      return { saved: true };
    }
    if (action === "change-password") {
      await this.staff(who);
      if (who!.synthetic) fail("Demo passwords cannot be changed.");
      const u = await this.one("SELECT * FROM users WHERE id=?", who!.user_id);
      await this.limit(`password:${u!.id}`, 10);
      if (
        (await password(
          txt(d.currentPassword, 200),
          u!.password.split(":")[0],
        )) !== u!.password
      )
        fail("Current password is incorrect.", 401);
      const next = txt(d.password, 200);
      if (next.length < 12) fail("Use a password of at least 12 characters.");
      await this.db.batch([
        this.db
          .prepare("UPDATE users SET password=? WHERE id=?")
          .bind(await password(next), u!.id),
        this.db
          .prepare("DELETE FROM auth WHERE user_id=? AND token!=?")
          .bind(u!.id, who!.token),
      ]);
      return { saved: true };
    }
    if (action === "join-class") {
      const c = await this.one(
        "SELECT * FROM classes WHERE join_code=?",
        txt(d.code, 20).toUpperCase(),
      );
      if (!c) fail("Class code not found.");
      const alias = txt(d.alias, 30).toUpperCase();
      if (!/^[A-Z0-9_-]{3,30}$/.test(alias))
        fail(
          "Use 3–30 letters, numbers, underscores or hyphens for your learning name.",
        );
      const secret = txt(d.password, 200);
      if (secret.length < 12)
        fail("Use a private password of at least 12 characters.");
      let member = await this.one(
        "SELECT * FROM class_members WHERE class_id=? AND alias=?",
        c.id,
        alias,
      );
      let created = false;
      if (!member) {
        if (d.newMember !== true)
          fail("Learning name not found. Choose Join for the first time.");
        const mid = id();
        await this.run(
          "INSERT OR IGNORE INTO class_members(id,class_id,alias,password,created) VALUES(?,?,?,?,?)",
          mid,
          c.id,
          alias,
          await password(secret),
          now(),
        );
        // A concurrent request may have created the same alias first; re-read and verify it.
        member = await this.one(
          "SELECT * FROM class_members WHERE class_id=? AND alias=?",
          c.id,
          alias,
        );
        if (!member) fail("Could not create your learning name. Please retry.");
        created = member.id === mid;
      }
      if (!created) {
        await this.limit(`member:${member.id}`, 10);
        if (
          (await password(secret, member.password.split(":")[0])) !==
          member.password
        )
          fail("Learning name or password is incorrect.", 401);
      }
      const raw = await this.cookie(null, null);
      await this.run(
        "UPDATE auth SET member_id=? WHERE token=?",
        member.id,
        await hash(raw),
      );
      return { cookie: raw };
    }
    if (action === "open-check") {
      if (!who?.member_id) fail("Join your class first.", 401);
      const member = await this.one(
        "SELECT * FROM class_members WHERE id=?",
        who.member_id,
      );
      const check = await this.one(
        "SELECT * FROM sessions WHERE id=? AND class_id=? AND workflow!='legacy'",
        txt(d.sessionId),
        member!.class_id,
      );
      if (!check) fail("Check access denied.", 403);
      let p = await this.one(
        "SELECT * FROM participants WHERE session_id=? AND member_id=?",
        check.id,
        member!.id,
      );
      if (!p) {
        const pid = id();
        await this.run(
          "INSERT OR IGNORE INTO participants(id,session_id,code,pin_hash,study_group,created,member_id) VALUES(?,?,?,?,?,?,?)",
          pid,
          check.id,
          member!.alias,
          await hash(token()),
          "B",
          now(),
          member!.id,
        );
        p = await this.one(
          "SELECT * FROM participants WHERE session_id=? AND member_id=?",
          check.id,
          member!.id,
        );
      }
      if (!p)
        fail(
          "This check could not be opened for your account. Ask your teacher for a fresh check.",
          409,
        );
      await this.run(
        "UPDATE auth SET participant_id=? WHERE token=?",
        p.id,
        who.token,
      );
      return {};
    }
    if (action === "create") {
      await this.staff(who);
      return { id: await this.createSession(who!, d) };
    }
    if (action === "save-question-bank") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Only teachers can save question banks.", 403);
      const bankId = d.bankId ? txt(d.bankId, 80) : id();
      const name = txt(d.name, 100);
      const description = d.description ? txt(d.description, 500) : null;
      const visibility = d.visibility === "public" ? "public" : "private";
      const existing = await this.one("SELECT id,owner FROM question_banks WHERE id=?", bankId);
      if (existing && existing.owner !== who!.user_id) fail("Question bank not found.", 404);
      if (who!.synthetic && visibility === "public") fail("Synthetic accounts cannot publish shared banks.", 403);
      if (!Array.isArray(d.questions) || !d.questions.length || d.questions.length > 30)
        fail("Choose 1–30 questions for the bank.");
      const questions = d.questions.map((q: unknown) => {
        const value = typeof q === "string" ? q : JSON.stringify(q);
        return txt(value, 10000);
      });
      if (new Set(questions).size !== questions.length) fail("Remove duplicate questions before saving.");
      if (existing) {
        await this.run(
          "UPDATE question_banks SET name=?,description=?,visibility=?,updated=? WHERE id=?",
          name, description, visibility, now(), bankId,
        );
      } else {
        await this.run(
          "INSERT INTO question_banks(id,owner,name,description,visibility,created,updated) VALUES(?,?,?,?,?,?,?)",
          bankId, who!.user_id, name, description, visibility, now(), now(),
        );
      }
      await this.db.batch([
        this.db.prepare("DELETE FROM question_bank_entries WHERE bank_id=?").bind(bankId),
        ...questions.map((q: string) => this.db.prepare("INSERT INTO question_bank_entries(id,bank_id,question,created) VALUES(?,?,?,?)").bind(id(), bankId, q, now())),
      ]);
      return { ok: true, bankId };
    }
    if (action === "list-question-banks") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Only teachers can list question banks.", 403);
      const banks = await this.all(
        "SELECT b.*,(SELECT COUNT(*) FROM question_bank_entries be WHERE be.bank_id=b.id) AS question_count FROM question_banks b WHERE b.owner=? OR (b.visibility='public' AND ?=0) ORDER BY b.updated DESC",
        who!.user_id, who!.synthetic ? 1 : 0,
      );
      return { ok: true, banks };
    }
    if (action === "import-question-bank") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Only teachers can import question banks.", 403);
      const bankId = txt(d.bankId, 80);
      const bank = await this.one("SELECT * FROM question_banks WHERE id=? AND (owner=? OR (visibility='public' AND ?=0))", bankId, who!.user_id, who!.synthetic ? 1 : 0);
      if (!bank) fail("Question bank not found.", 404);
      const entries = await this.all("SELECT question FROM question_bank_entries WHERE bank_id=?", bankId);
      return { ok: true, bank, questions: entries.map((e: Row) => e.question) };
    }
    if (action === "bulk-import-participants") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Only teachers can import participants.", 403);
      const s = await this.session(txt(d.sessionId), who, true);
      const csv = txt(d.csv, 64000);
      const lines = csv.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) fail("CSV must have a header row and at least one participant.", 400);
      const header = lines[0].split(",").map((h) => h.trim());
      const aliasIdx = header.indexOf("alias");
      if (aliasIdx < 0) fail("CSV must have an 'alias' column.", 400);
      const aliases = lines.slice(1).map((line) => line.split(",")[aliasIdx]?.trim());
      if (aliases.length > 50 || aliases.some((alias) => !alias || !/^[A-Za-z0-9_-]{3,30}$/.test(alias)))
        fail("Use 1–50 rows with valid anonymous aliases (3–30 letters, digits, underscores or hyphens).");
      if (new Set(aliases.map((alias) => alias!.toLowerCase())).size !== aliases.length)
        fail("Remove duplicate aliases before importing.");
      const roster = await this.roster(s, aliases.length, "all-b");
      // Aliases only map this private one-time download, never persist identifying data.
      const imported = roster.map((entry, i) => ({ ...entry, alias: aliases[i] }));
      return { ok: true, imported, count: imported.length };
    }
    if (action === "set-participant-accommodation") {
      await this.staff(who);
      if (who!.role !== "teacher") fail("Only teachers can manage accommodations.", 403);
      const s = await this.session(txt(d.sessionId), who, true);
      if (s.workflow !== "self-paced") fail("Extra time is available for self-paced checks only.");
      const pid = txt(d.participantId, 80);
      if (!(await this.one("SELECT id FROM participants WHERE id=? AND session_id=?", pid, s.id))) fail("Participant not found.", 404);
      const multiplier = Number(d.timeMultiplier);
      if (typeof d.timeMultiplier !== "number" || !Number.isFinite(multiplier) || multiplier < 1 || multiplier > 3) fail("Choose a time multiplier between 1 and 3.");
      await this.run("INSERT INTO participant_accommodations(id,participant_id,time_multiplier,created) VALUES(?,?,?,?) ON CONFLICT(participant_id) DO UPDATE SET time_multiplier=excluded.time_multiplier", id(), pid, multiplier, now());
      return { ok: true };
    }
    if (
      [
        "approve",
        "edit-question",
        "roster",
        "window",
        "allocate",
        "grant",
        "evaluation",
        "delete",
        "rotate",
        "demo-due",
        "dropout",
      ].includes(action)
    ) {
      const s = await this.session(
        txt(d.sessionId),
        who,
        action !== "allocate",
      );
      if (action === "dropout") {
        if (typeof d.dropout !== "boolean") fail("Invalid dropout status.");
        await this.run(
          "UPDATE participants SET dropout=? WHERE id=? AND session_id=?",
          d.dropout ? 1 : 0,
          d.participantId,
          s.id,
        );
        return {};
      }
      if (action === "approve") {
        await this.run("UPDATE sessions SET approved=1 WHERE id=?", s.id);
        return {};
      }
      if (action === "edit-question") {
        if (
          await this.one(
            "SELECT a.id FROM attempts a JOIN participants p ON p.id=a.participant_id WHERE p.session_id=? LIMIT 1",
            s.id,
          )
        )
          fail(
            "Question sets are locked once an assessment starts. Create a new session to revise them.",
          );
        const qs = JSON.parse(s.questions) as Question[],
          index = qs.findIndex((q) => q.id === d.questionId);
        if (index < 0) fail("Question not found.");
        const q = qs[index],
          answer = txt(d.answer, 100);
        if (q.kind === "number" && numberValue(answer) === null)
          fail("The answer must be a number or fraction.");
        if (q.kind === "choice" && !["A", "B", "C", "D"].includes(answer))
          fail("Choice answer must be A, B, C or D.");
        if (
          q.kind === "roots" &&
          (!answer.split(",").every((x) => numberValue(x) !== null) ||
            answer.split(",").length !== 2)
        )
          fail("Enter two numeric roots separated by a comma.");
        qs[index] = {
          ...q,
          prompt: txt(d.prompt, 1000),
          answer,
          explanation: txt(d.explanation, 2000),
          objective: txt(d.objective, 200),
          difficulty: int(d.difficulty, 1, 3),
          patterns: {},
        };
        await this.run(
          "UPDATE sessions SET questions=?,approved=0 WHERE id=?",
          JSON.stringify(qs),
          s.id,
        );
        return {};
      }
      if (action === "roster") {
        const allocation = ["random", "balanced", "all-b"].includes(
          d.allocation,
        )
          ? d.allocation
          : "balanced";
        if (
          allocation === "random" &&
          !s.synthetic &&
          d.randomApproved !== true
        )
          fail("Random allocation requires study approval.");
        return {
          roster: await this.roster(s, int(d.count, 1, 50), allocation),
        };
      }
      if (action === "allocate") {
        const p = await this.one(
          "SELECT * FROM participants WHERE id=? AND session_id=?",
          d.participantId,
          s.id,
        );
        if (!p) fail("Participant not found.", 404);
        if (
          await this.one(
            "SELECT id FROM attempts WHERE participant_id=?",
            p!.id,
          )
        )
          fail("Allocation is locked after the first assessment starts.");
        if (!["A", "B"].includes(d.group)) fail("Choose group A or B.");
        await this.run(
          "UPDATE participants SET study_group=? WHERE id=?",
          d.group,
          p!.id,
        );
        return {};
      }
      if (action === "window") {
        if (d.stage === "closed") {
          const released = JSON.parse(s.release);
          if (s.stage !== "closed" && !released.includes(s.stage))
            released.push(s.stage);
          await this.run(
            "UPDATE sessions SET stage=?,window_ends=0,release=? WHERE id=?",
            "closed",
            JSON.stringify(released),
            s.id,
          );
          return {};
        }
        if (!["baseline", "immediate", "delayed"].includes(d.stage))
          fail("Invalid assessment stage.");
        if (!s.approved) fail("Review and approve the questions first.");
        if (JSON.parse(s.release).includes(d.stage))
          fail(
            "This form has already been released. Start a new session to reassess.",
          );
        if (s.stage !== "closed")
          fail("Close the current window before opening another.");
        await this.run(
          "UPDATE sessions SET stage=?,window_ends=? WHERE id=?",
          d.stage,
          now() + int(d.minutes ?? 20, 1, 120) * 60000,
          s.id,
        );
        return {};
      }
      if (action === "rotate") {
        const code = token().slice(0, 10).toUpperCase();
        await this.run(
          "UPDATE sessions SET code=?,code_expires=? WHERE id=?",
          code,
          now() + 30 * 86400000,
          s.id,
        );
        return { code };
      }
      if (action === "grant") {
        const u = await this.one(
          "SELECT * FROM users WHERE username=? AND role=? AND synthetic=0",
          txt(d.username, 254).toLowerCase(),
          "researcher",
        );
        if (!u) fail("An authorized researcher account is required.");
        await this.run(
          "INSERT OR IGNORE INTO grants(session_id,user_id) VALUES(?,?)",
          s.id,
          u.id,
        );
        return {};
      }
      if (action === "evaluation") {
        await this.run(
          "UPDATE sessions SET setup_minutes=?,interpret_minutes=?,teacher_rating=?,teacher_feedback=? WHERE id=?",
          int(d.setupMinutes, 0, 600),
          int(d.interpretMinutes, 0, 600),
          int(d.rating, 1, 5),
          typeof d.feedback === "string" ? d.feedback.slice(0, 2000) : "",
          s.id,
        );
        return {};
      }
      if (action === "demo-due") {
        if (!s.synthetic)
          fail("Time overrides are only available in synthetic sessions.", 403);
        await this.run(
          "UPDATE attempts SET retention_due=? WHERE stage=? AND participant_id IN (SELECT id FROM participants WHERE session_id=?)",
          now() - 1,
          "immediate",
          s.id,
        );
        return {};
      }
      if (action === "delete") {
        if (d.confirm !== s.name)
          fail("Type the session name to confirm deletion.");
        if(s.workflow === "adaptive"){const {PilotService}=await import("./pilot/service");await new PilotService(this).cleanupSession(s.id);}
        await this.db.batch([
          this.db
            .prepare(
              "DELETE FROM responses WHERE attempt_id IN (SELECT a.id FROM attempts a JOIN participants p ON p.id=a.participant_id WHERE p.session_id=?)",
            )
            .bind(s.id),
          ...["auth", "practice", "feedback", "attempts", "participant_accommodations"].map((t) =>
            this.db
              .prepare(
                `DELETE FROM ${t} WHERE participant_id IN (SELECT id FROM participants WHERE session_id=?)`,
              )
              .bind(s.id),
          ),
          this.db
            .prepare("DELETE FROM participants WHERE session_id=?")
            .bind(s.id),
          this.db.prepare("DELETE FROM grants WHERE session_id=?").bind(s.id),
          this.db.prepare("DELETE FROM sessions WHERE id=?").bind(s.id),
        ]);
        return {};
      }
    }
    const { p, s } = await this.student(who);
    if (action === "save-draft") {
      const a = await this.one(
        "SELECT * FROM attempts WHERE participant_id=? AND stage=?",
        p.id,
        d.stage,
      );
      if (!a || a.submitted) fail("There is no open attempt.");
      if (
        !d.answers ||
        typeof d.answers !== "object" ||
        Array.isArray(d.answers) ||
        JSON.stringify(d.answers).length > 20000
      )
        fail("Invalid draft.");
      const draft: Row = {};
      for (const q of this.attemptQuestions(s, a)) {
        const r = d.answers[q.id];
        if (!r) continue;
        draft[q.id] = {
          answer: typeof r.answer === "string" ? r.answer.slice(0, 200) : "",
          confidence:
            typeof r.confidence === "number" ? int(r.confidence, 0, 100) : null,
          timeMs: int(r.timeMs ?? 0, 0, 7200000),
        };
      }
      await this.run(
        "UPDATE attempts SET draft=? WHERE id=? AND submitted IS NULL",
        JSON.stringify(draft),
        a.id,
      );
      return { saved: true };
    }
    if (action === "start") {
      const stage = d.stage;
      if (!["baseline", "immediate", "delayed"].includes(stage))
        fail("Invalid assessment stage.");
      if (
        s.workflow !== "self-paced" &&
        (s.stage !== stage || s.window_ends < now())
      )
        fail("Your teacher has not opened this assessment window.");
      if (!s.approved) fail("Questions are awaiting teacher approval.");
      const old = await this.one(
        "SELECT * FROM attempts WHERE participant_id=? AND stage=?",
        p.id,
        stage,
      );
      if (old?.submitted) fail("You have already submitted this assessment.");
      if (
        !(
          s.check_type === "quick"
            ? ["baseline"]
            : s.check_type === "independent"
              ? ["immediate"]
              : ["baseline", "immediate", "delayed"]
        ).includes(stage)
      )
        fail("This stage is not part of your check.");
      if (stage !== "baseline" && s.check_type !== "independent") {
        const previous = await this.one(
          "SELECT * FROM attempts WHERE participant_id=? AND stage=? AND submitted IS NOT NULL",
          p.id,
          stage === "immediate" ? "baseline" : "immediate",
        );
        if (!previous) fail("Complete the previous assessment first.");
        if (stage === "immediate" && !p.learning_started)
          fail("Open the guided learning material first.");
        if (
          stage === "delayed" &&
          s.workflow !== "legacy" &&
          !p.review_completed
        )
          fail("Complete your targeted review first.");
        if (stage === "delayed" && previous.retention_due > now())
          fail("Your retention check is not due yet.");
      }
      const qs = old ? this.attemptQuestions(s, old) : stage === "delayed" ? await this.retentionQuestions(p, s) : this.questions(s, stage);
      const started = old?.started ?? now();
      if (!old)
        await this.run(
          "INSERT INTO attempts(id,participant_id,stage,started,mode,question_ids) VALUES(?,?,?,?,?,?)",
          id(),
          p.id,
          stage,
          started,
          s.mode,
          JSON.stringify(qs.map((q) => q.id)),
        );
      // Apply accommodation time multiplier for self-paced assessments
      let timeLimitMs = s.time_limit * 60000;
      if (s.workflow === "self-paced") {
        const acc = await this.one(
          "SELECT time_multiplier FROM participant_accommodations WHERE participant_id=?",
          p.id,
        );
        if (acc?.time_multiplier) {
          timeLimitMs = Math.floor(timeLimitMs * Number(acc.time_multiplier));
        }
      }
      return {
        questions: qs.map(publicQuestion),
        stage,
        draft: old?.draft ? JSON.parse(old.draft) : {},
        windowEnds:
          s.workflow === "self-paced"
            ? started + timeLimitMs
            : s.window_ends,
      };
    }
    if (action === "submit") {
      const a = await this.one(
        "SELECT * FROM attempts WHERE participant_id=? AND stage=?",
        p.id,
        d.stage,
      );
      if (!a || a.submitted)
        fail("Assessment not started or already submitted.");
      if (s.workflow === "self-paced") {
        let timeLimitMs = s.time_limit * 60000;
        const acc = await this.one(
          "SELECT time_multiplier FROM participant_accommodations WHERE participant_id=?",
          p.id,
        );
        if (acc?.time_multiplier) {
          timeLimitMs = Math.floor(timeLimitMs * Number(acc.time_multiplier));
        }
        if (now() > a.started + timeLimitMs)
          fail(
            "This assessment window is closed. Your answers were not submitted.",
          );
      } else if (s.stage !== d.stage || now() > s.window_ends) {
        fail(
          "This assessment window is closed. Your answers were not submitted.",
        );
      }
      const qs = this.attemptQuestions(s, a);
      if (!Array.isArray(d.answers) || d.answers.length !== qs.length)
        fail("Answer every question and rate your confidence.");
      const rows = qs.map((q) => {
        const r = d.answers.find((x: Row) => x.id === q.id);
        if (!r) fail("A question is missing.");
        return {
          q,
          answer: txt(r.answer, 200),
          confidence: int(r.confidence, 0, 100),
          timeMs: int(r.timeMs ?? 0, 0, 7200000),
          ...score(q, txt(r.answer, 200)),
        };
      });
      // A conditional claim and conditional inserts in one D1 transaction make submissions idempotent.
      const stamp = now();
      const claim = token();
      await this.db.batch([
        this.db
          .prepare(
            "UPDATE attempts SET submitted=?,score=?,retention_due=? WHERE id=? AND submitted IS NULL",
          )
          .bind(
            stamp,
            pct(rows),
            d.stage === "immediate" && s.check_type !== "independent"
              ? stamp + s.delay_days * 86400000
              : null,
            a.id,
          ),
        ...rows.map((r) =>
          this.db
            .prepare(
              "INSERT INTO responses(id,attempt_id,question_id,concept,answer,correct,confidence,time_ms,misconception,classification) SELECT ?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM responses WHERE attempt_id=? AND question_id=?)",
            )
            .bind(
              `${claim}-${r.q.id}`,
              a.id,
              r.q.id,
              r.q.concept,
              r.answer,
              r.correct,
              r.confidence,
              r.timeMs,
              r.misconception,
              r.classification,
              a.id,
              r.q.id,
            ),
        ),
      ]);
      return { submitted: true };
    }
    if (action === "learning") {
      const a = await this.one(
        "SELECT * FROM attempts WHERE participant_id=? AND stage=? AND submitted IS NOT NULL",
        p.id,
        "baseline",
      );
      if (!a) fail("Complete baseline first.");
      await this.run(
        "UPDATE participants SET learning_started=COALESCE(learning_started,?) WHERE id=?",
        now(),
        p.id,
      );
      return { materials: this.learningMaterials(s) };
    }
    if (action === "practice") {
      if (!p.review_started) fail("Start the review timer first.");
      if (
        s.workflow !== "self-paced" &&
        !JSON.parse(s.release).includes("immediate")
      )
        fail("Practice opens after the verification window is closed.");
      if (p.study_group !== "B")
        fail("Your study condition uses general review.");
      const qs = await this.practicePlan(p, s);
      const q = qs.find((q) => q.id === d.questionId);
      if (!q) fail("This question is not in your practice plan.");
      const answer = txt(d.answer, 200),
        confidence = int(d.confidence, 0, 100),
        result = score(q, answer);
      const old = await this.one(
        "SELECT * FROM practice WHERE participant_id=? AND question_id=?",
        p.id,
        q.id,
      );
      if (!old)
        await this.run(
          "INSERT OR IGNORE INTO practice(id,participant_id,question_id,answer,correct,confidence,created) VALUES(?,?,?,?,?,?,?)",
          id(),
          p.id,
          q.id,
          answer,
          result.correct,
          confidence,
          now(),
        );
      return {
        correct: old?.correct ?? result.correct,
        answer: q.answer,
        explanation: q.explanation,
      };
    }
    if (action === "review-start") {
      if (
        (s.workflow !== "self-paced" &&
          !JSON.parse(s.release).includes("immediate")) ||
        !(await this.one(
          "SELECT id FROM attempts WHERE participant_id=? AND stage=? AND submitted IS NOT NULL",
          p.id,
          "immediate",
        ))
      )
        fail(
          "Complete verification and wait for the teacher to close the window.",
        );
      await this.run(
        "UPDATE participants SET review_started=COALESCE(review_started,?) WHERE id=? AND review_completed IS NULL",
        now(),
        p.id,
      );
      return {};
    }
    if (action === "review-complete") {
      if (
        s.workflow !== "self-paced" &&
        !JSON.parse(s.release).includes("immediate")
      )
        fail("Wait for your teacher to close verification.");
      if (
        !p.review_started ||
        now() - p.review_started < s.review_minutes * 60000
      )
        fail(
          `Use the full ${s.review_minutes}-minute review period before completing.`,
        );
      if (p.study_group === "B") {
        const plan = await this.practicePlan(p, s);
        const done = await this.all(
          "SELECT question_id FROM practice WHERE participant_id=?",
          p.id,
        );
        if (!plan.every((q) => done.some((x) => x.question_id === q.id)))
          fail(
            "Retrieve an answer to every recommended practice question first.",
          );
      }
      await this.run(
        "UPDATE participants SET review_completed=? WHERE id=?",
        now(),
        p.id,
      );
      return {};
    }
    if (action === "feedback") {
      await this.run(
        "INSERT INTO feedback(participant_id,rating,text,created) VALUES(?,?,?,?) ON CONFLICT(participant_id) DO UPDATE SET rating=excluded.rating,text=excluded.text,created=excluded.created",
        p.id,
        int(d.rating, 1, 5),
        typeof d.text === "string" ? d.text.slice(0, 1000) : "",
        now(),
      );
      return {};
    }
    fail("Unknown action.", 404);
  }
  async state(who: Row | null, sid?: string): Promise<Row> {
    if (!who) return { user: null, registrationEnabled: true };
    let membership: Row = {};
    if (who.member_id) {
      const c = await this.one(
        "SELECT c.*,m.alias FROM class_members m JOIN classes c ON c.id=m.class_id WHERE m.id=?",
        who.member_id,
      );
      if (!c) fail("Class membership not found.", 401);
      membership = {
        className: c.name,
        assignments: await this.all(
          "SELECT s.id,s.name,s.check_type,s.objective,s.due_at,s.mode,s.time_limit FROM sessions s WHERE class_id=? AND workflow!='legacy' ORDER BY created DESC",
          c.id,
        ),
      };
      if (!who.participant_id)
        return {
          ...membership,
          user: { role: "student", name: c.alias },
          session: null,
          attempts: [],
          reports: [],
        };
    }
    if (who.participant_id) {
      const current=await this.student(who);
      if(current.s.workflow === "adaptive") {const {PilotService}=await import("./pilot/service");return {...membership,user:{role:"student",name:current.p.code,synthetic:current.s.synthetic},session:{id:current.s.id,name:current.s.name,workflow:"adaptive",synthetic:current.s.synthetic},attempts:[],reports:[],pilot:await new PilotService(this).studentState(who)};}
      const { p, s } = await this.student(who),
        as = await this.all(
          "SELECT * FROM attempts WHERE participant_id=?",
          p.id,
        ),
        released =
          s.workflow === "self-paced"
            ? as.filter((a) => a.submitted).map((a) => a.stage)
            : JSON.parse(s.release);
      const responseRows = await this.all(
        "SELECT r.* FROM responses r JOIN attempts a ON a.id=r.attempt_id WHERE a.participant_id=?",
        p.id,
      );
      const responsesByAttempt = new Map<string, Row[]>();
      for (const row of responseRows) {
        const bucket = responsesByAttempt.get(row.attempt_id) ?? [];
        bucket.push(row);
        responsesByAttempt.set(row.attempt_id, bucket);
      }
      const reports = [];
      for (const a of as) {
        if (!a.submitted) continue;
        if (!released.includes(a.stage)) {
          reports.push({ stage: a.stage, submitted: true, withheld: true });
          continue;
        }
        const rows = responsesByAttempt.get(a.id) ?? [];
        const qs = JSON.parse(s.questions) as Question[];
        reports.push({
          stage: a.stage,
          score: a.score,
          brier: brier(rows as { correct: number; confidence: number }[]),
          mode: a.mode,
          rows: rows.map((r) => ({
            ...r,
            explanation: qs.find((q) => q.id === r.question_id)?.explanation,
            correctAnswer: qs.find((q) => q.id === r.question_id)?.answer,
          })),
        });
      }
      const plan =
        released.includes("immediate") &&
        as.some((a) => a.stage === "immediate" && a.submitted) &&
        p.study_group === "B"
          ? await this.practicePlan(p, s)
          : [];
      const done = await this.all(
        "SELECT question_id,correct FROM practice WHERE participant_id=?",
        p.id,
      );
      return {
        ...membership,
        user: { role: "student", name: p.code, synthetic: s.synthetic },
        participant: {
          code: p.code,
          group: p.study_group,
          learningStarted: p.learning_started,
          reviewStarted: p.review_started,
          reviewCompleted: p.review_completed,
        },
        session: {
          id: s.id,
          checkType: s.check_type,
          workflow: s.workflow,
          dueAt: s.due_at,
          timeLimit: s.time_limit,
          resources: s.resources,
          name: s.name,
          mode: s.mode,
          stage: s.stage,
          windowEnds: s.window_ends,
          synthetic: s.synthetic,
          delayDays: s.delay_days,
          reviewMinutes: s.review_minutes,
          approved: s.approved,
          release: released,
        },
        attempts: as.map((a) => ({
          stage: a.stage,
          submitted: !!a.submitted,
          retentionDue: a.retention_due,
        })),
        reports,
        practice: plan.map((q) => ({
          ...publicQuestion(q),
          done: done.find((x) => x.question_id === q.id),
        })),
        materials: as.some((a) => a.stage === "baseline" && a.submitted)
          ? this.learningMaterials(s)
          : null,
      };
    }
    const sessions = await this.all(
      "SELECT DISTINCT s.id,s.name,s.class_id,c.name AS class_name,s.synthetic,s.stage,s.mode,s.created,s.owner,s.check_type,s.due_at,(SELECT COUNT(*) FROM participants p WHERE p.session_id=s.id) AS participants FROM sessions s JOIN classes c ON c.id=s.class_id LEFT JOIN grants g ON g.session_id=s.id WHERE s.owner=? OR g.user_id=? ORDER BY s.created DESC",
      who.user_id,
      who.user_id,
    );
    const overview =
      who.role === "teacher"
        ? await this.one(
            `SELECT
      (SELECT COUNT(DISTINCT a.participant_id) FROM responses r JOIN attempts a ON a.id=r.attempt_id JOIN participants p ON p.id=a.participant_id JOIN sessions s ON s.id=p.session_id WHERE s.owner=? AND a.stage='immediate' AND r.correct=0) AS needsPractice,
      (SELECT COUNT(*) FROM attempts a JOIN participants p ON p.id=a.participant_id JOIN sessions s ON s.id=p.session_id WHERE s.owner=? AND a.stage='immediate' AND a.retention_due IS NOT NULL AND NOT EXISTS(SELECT 1 FROM attempts d WHERE d.participant_id=p.id AND d.stage='delayed' AND d.submitted IS NOT NULL)) AS upcomingRetention`,
            who.user_id,
            who.user_id,
          )
        : null;
    const base = {
      priority2: true,
      overview,
      user: { role: who.role, name: who.username, synthetic: who.synthetic, guardianOwner: isGuardianOwner(who, this.config.GUARDIAN_OWNER_USER_ID) },
      sessions,
      members: await this.all(
        "SELECT m.id,m.class_id,m.alias,m.created FROM class_members m JOIN classes c ON c.id=m.class_id WHERE c.owner=?",
        who.user_id,
      ),
      classes: await this.all(
        "SELECT c.*, (SELECT COUNT(*) FROM class_members m WHERE m.class_id=c.id) AS members FROM classes c WHERE owner=?",
        who.user_id,
      ),
    };
    if (!sid) return base;
    const s = await this.session(sid, who);
    const ps = await this.all(
      "SELECT p.id,p.code,p.study_group,p.review_completed,p.dropout,f.rating,COALESCE(ac.time_multiplier,1) AS time_multiplier FROM participants p LEFT JOIN feedback f ON f.participant_id=p.id LEFT JOIN participant_accommodations ac ON ac.participant_id=p.id WHERE p.session_id=? ORDER BY p.code",
      sid,
    );
    const as = await this.all(
      "SELECT a.*,p.code,p.study_group FROM attempts a JOIN participants p ON p.id=a.participant_id WHERE p.session_id=?",
      sid,
    );
    const rows = await this.all(
      "SELECT r.*,a.stage,p.study_group,p.code FROM responses r JOIN attempts a ON a.id=r.attempt_id JOIN participants p ON p.id=a.participant_id WHERE p.session_id=?",
      sid,
    );
    const groups = ["A", "B"].map((group) => {
      const members = ps.filter((p) => p.study_group === group);
      const outcomes = members.map((p) => {
        const a = as.filter((a) => a.participant_id === p.id && a.submitted);
        return {
          baseline: a.find((a) => a.stage === "baseline")?.score,
          immediate: a.find((a) => a.stage === "immediate")?.score,
          delayed: a.find((a) => a.stage === "delayed")?.score,
        };
      });
      const paired = outcomes.filter(
        (o) => o.baseline !== undefined && o.delayed !== undefined,
      );
      return {
        group,
        n: members.length,
        baseline: estimate(
          outcomes.flatMap((o) =>
            o.baseline === undefined ? [] : [o.baseline],
          ),
        ),
        immediate: estimate(
          outcomes.flatMap((o) =>
            o.immediate === undefined ? [] : [o.immediate],
          ),
        ),
        delayed: estimate(
          outcomes.flatMap((o) => (o.delayed === undefined ? [] : [o.delayed])),
        ),
        gain: estimate(paired.map((o) => o.delayed - o.baseline)),
        brier: brier(rows.filter((r) => r.study_group === group) as { correct: number; confidence: number }[]),
      };
    });
    const misconceptions: Record<string, number> = {};
    for (const r of rows.filter((r) => !r.correct))
      misconceptions[r.misconception] =
        (misconceptions[r.misconception] ?? 0) + 1;
    const completed = ps.filter((p) =>
      (s.check_type === "quick"
        ? ["baseline"]
        : s.check_type === "independent"
          ? ["immediate"]
          : ["baseline", "immediate", "delayed"]
      ).every((stage) =>
        as.some(
          (a) => a.participant_id === p.id && a.stage === stage && a.submitted,
        ),
      ),
    ).length;
    const selected = {
      ...s,
      questions: s.owner === who.user_id ? JSON.parse(s.questions) : undefined,
      release: JSON.parse(s.release),
    };
    return {
      ...base,
      selected,
      participants: ps.map((p) => ({
        ...p,
        attempts: as
          .filter((a) => a.participant_id === p.id)
          .map((a) => ({
            stage: a.stage,
            score: a.score,
            submitted: a.submitted,
            retentionDue: a.retention_due,
            mode: a.mode,
          })),
        responses: rows.filter((r) => r.code === p.code),
      })),
      metrics: {
        adjusted: baselineAdjusted(
          ps.flatMap((p) => {
            const a = as.filter(
                (a) => a.participant_id === p.id && a.submitted,
              ),
              b = a.find((a) => a.stage === "baseline"),
              d = a.find((a) => a.stage === "delayed");
            return b && d
              ? [{ baseline: b.score, delayed: d.score, group: p.study_group }]
              : [];
          }),
        ),
        groups,
        misconceptions,
        completed,
        active: ps.filter((p) => as.some((a) => a.participant_id === p.id))
          .length,
        brier: brier(rows as { correct: number; confidence: number }[]),
        satisfaction: mean(
          ps.filter((p) => p.rating !== null).map((p) => p.rating),
        ),
        satisfactionN: ps.filter((p) => p.rating !== null).length,
        reviewCompleted: ps.filter((p) => p.review_completed).length,
        stages: ["baseline", "immediate", "delayed"].map((stage) => ({
          stage,
          n: as.filter((a) => a.stage === stage && a.submitted).length,
          score: mean(
            as
              .filter((a) => a.stage === stage && a.submitted)
              .map((a) => a.score),
          ),
        })),
      },
    };
  }
  async export(who: Row | null, sid: string): Promise<string>;
  async export(who: Row | null, sid: string, format: "json"): Promise<Row[]>;
  async export(who: Row | null, sid: string, format: "csv" | "json" = "csv") {
    const s = await this.session(sid, who);
    const ps = await this.all(
      "SELECT p.*,f.rating,f.text AS survey_text FROM participants p LEFT JOIN feedback f ON f.participant_id=p.id WHERE p.session_id=?",
      sid,
    );
    const [allAttempts, allPractice, allResponses] = await Promise.all([
      this.all(
        "SELECT a.* FROM attempts a JOIN participants p ON p.id=a.participant_id WHERE p.session_id=? ORDER BY a.rowid",
        sid,
      ),
      this.all(
        "SELECT pr.* FROM practice pr JOIN participants p ON p.id=pr.participant_id WHERE p.session_id=? ORDER BY pr.rowid",
        sid,
      ),
      this.all(
        "SELECT r.* FROM responses r JOIN attempts a ON a.id=r.attempt_id JOIN participants p ON p.id=a.participant_id WHERE p.session_id=? ORDER BY r.rowid",
        sid,
      ),
    ]);
    const groupBy = (rows: Row[], key: string) => {
      const grouped = new Map<string, Row[]>();
      for (const row of rows) {
        const bucket = grouped.get(row[key]) ?? [];
        bucket.push(row);
        grouped.set(row[key], bucket);
      }
      return grouped;
    };
    const attemptsByParticipant = groupBy(allAttempts, "participant_id");
    const practiceByParticipant = groupBy(allPractice, "participant_id");
    const responsesByAttempt = groupBy(allResponses, "attempt_id");
    const out: Row[] = [];
    for (const p of ps) {
      const as = attemptsByParticipant.get(p.id) ?? [];
      const prs = practiceByParticipant.get(p.id) ?? [];
      for (const stage of s.check_type === "quick"
        ? ["baseline"]
        : s.check_type === "independent"
          ? ["immediate"]
          : ["baseline", "immediate", "delayed"]) {
        const a = as.find((a) => a.stage === stage);
        let rs = a ? (responsesByAttempt.get(a.id) ?? []) : [];
        if (!rs.length) rs = [{}];
        for (const r of rs)
          out.push({
            data_type: s.synthetic
              ? "synthetic"
              : s.school_approved
                ? "pilot"
                : "classroom",
            session_id: s.id,
            session_name: s.name,
            check_type: s.check_type,
            learning_objective: s.objective,
            allowed_resources: s.resources,
            class_name: (s as Row).class_name,
            participant_code: p.code,
            study_group: p.study_group,
            stage,
            mode: a?.mode ?? s.mode,
            question_id: r.question_id ?? "",
            concept: r.concept ?? "",
            answer: r.answer ?? "",
            correct: r.correct ?? "",
            confidence: r.confidence ?? "",
            brier:
              r.correct === undefined
                ? ""
                : (r.confidence / 100 - r.correct) ** 2,
            time_ms_client: r.time_ms ?? "",
            assessment_elapsed_ms: a?.submitted ? a.submitted - a.started : "",
            misconception: r.misconception ?? "",
            classification: r.classification ?? "",
            score: a?.score ?? "",
            baseline: as.find((a) => a.stage === "baseline")?.score ?? "",
            immediate: as.find((a) => a.stage === "immediate")?.score ?? "",
            delayed: as.find((a) => a.stage === "delayed")?.score ?? "",
            submitted_at: a?.submitted
              ? new Date(a.submitted).toISOString()
              : "",
            retention_due: as.find((a) => a.stage === "immediate")
              ?.retention_due
              ? new Date(
                  as.find((a) => a.stage === "immediate")!.retention_due,
                ).toISOString()
              : "",
            missing_assessment: a?.submitted ? 0 : 1,
            dropout: p.dropout,
            intervention_type:
              p.study_group === "B" ? "targeted retrieval" : "general review",
            intervention_completed: p.review_completed ? 1 : 0,
            practice_count: prs.length,
            student_rating: p.rating ?? "",
            student_feedback: p.survey_text ?? "",
            teacher_setup_minutes: s.setup_minutes ?? "",
            teacher_interpret_minutes: s.interpret_minutes ?? "",
            teacher_rating: s.teacher_rating ?? "",
            teacher_feedback: s.teacher_feedback ?? "",
          });
      }
    }
    if (format === "json") return out;
    const keys = out.length
      ? Object.keys(out[0])
      : ["data_type", "participant_code", "stage", "missing_assessment"];
    const cell = (v: unknown) => {
      let t = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(t) && typeof v !== "number") t = "'" + t;
      return '"' + t.replaceAll('"', '""') + '"';
    };
    return (
      "\uFEFF" +
      [
        keys.join(","),
        ...out.map((r) => keys.map((k) => cell(r[k])).join(",")),
      ].join("\r\n")
    );
  }
  async demo() {
    const uid = id();
    await this.run(
      "INSERT INTO users(id,username,password,role,synthetic) VALUES(?,?,?,?,1)",
      uid,
      `demo-${uid.slice(0, 8)}`,
      "disabled",
      "teacher",
    );
    const who = { user_id: uid, role: "teacher", synthetic: 1 };
    const sid = await this.createSession(who, {
      className: "Mathematics · Grade 10",
      name: "Quadratics: from answers to understanding",
      mode: "supervised",
      delayDays: 7,
      reviewMinutes: 1,
    });
    const s = (await this.one("SELECT * FROM sessions WHERE id=?", sid))!;
    const roster = await this.roster(s, 12, "balanced");
    await this.run(
      "UPDATE sessions SET approved=1,release=? WHERE id=?",
      JSON.stringify(["baseline", "immediate", "delayed"]),
      sid,
    );
    for (let i = 0; i < roster.length; i++) {
      const p = roster[i];
      for (const [j, stage] of ["baseline", "immediate", "delayed"].entries()) {
        if (i === 11 && j === 2) continue;
        const qs = this.questions(s, stage),
          aid = id(),
          n = Math.min(
            5,
            2 + ((i + j) % 3) + (p.group === "B" && j > 0 ? 1 : 0),
          ),
          stamp = now() - (8 - j * 4) * 86400000;
        await this.run(
          "INSERT INTO attempts(id,participant_id,stage,started,submitted,score,mode,question_ids,retention_due) VALUES(?,?,?,?,?,?,?,?,?)",
          aid,
          p.id,
          stage,
          stamp - 180000,
          stamp,
          (n / 5) * 100,
          "supervised",
          JSON.stringify(qs.map((q) => q.id)),
          stage === "immediate" ? now() - 1000 : null,
        );
        for (let k = 0; k < qs.length; k++) {
          const q = qs[k],
            correct = k < n;
          await this.run(
            "INSERT INTO responses(id,attempt_id,question_id,concept,answer,correct,confidence,time_ms,misconception,classification) VALUES(?,?,?,?,?,?,?,?,?,?)",
            id(),
            aid,
            q.id,
            q.concept,
            correct ? q.answer : "0",
            correct ? 1 : 0,
            correct ? 70 + (i % 3) * 10 : 80,
            30000,
            correct ? null : q.concept,
            correct ? "none" : "concept-needs-review",
          );
        }
      }
      if (i < 9)
        await this.run(
          "UPDATE participants SET review_completed=? WHERE id=?",
          now(),
          p.id,
        );
    }
    const live = await this.createSession(who, {
      classId: s.class_id,
      name: "Try the student journey",
      mode: "unsupervised",
      delayDays: 7,
      reviewMinutes: 1,
    });
    const ls = (await this.one("SELECT * FROM sessions WHERE id=?", live))!;
    const starter = await this.roster(ls, 1, "all-b");
    await this.run(
      "UPDATE sessions SET approved=1,stage=?,window_ends=? WHERE id=?",
      "baseline",
      now() + 120 * 60000,
      live,
    );
    return {
      cookie: await this.cookie(uid, null),
      demoStaff: await this.cookie(uid, null),
      id: sid,
      demoStudent: {
        ...starter[0],
        participantCode: starter[0].code,
        sessionId: live,
        code: ls.code,
      },
    };
  }
}
