import { build } from "esbuild";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { subjects, questionsFor } from "./fixtures/generic-subjects.mjs";
const dir = mkdtempSync(join(tmpdir(), "learnproof-tests-"));
await build({
  entryPoints: ["lib/service.ts", "lib/content.ts", "lib/results-pdf.ts"],
  outdir: dir,
  bundle: true,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const load = (name) => import(pathToFileURL(join(dir, name)).href);
const { Service } = await load("service.mjs");
const { bank, score, brier, numberValue, baselineAdjusted } = await load(
  "content.mjs",
);
const sqlite = new DatabaseSync(join(dir, "test.sqlite"));
for (const f of readdirSync("drizzle")
  .filter((f) => f.endsWith(".sql"))
  .sort())
  sqlite.exec(readFileSync("drizzle/" + f, "utf8"));
let prepares = 0;
const db = {
  prepare(sql) {
    prepares++;
    let values = [];
    const self = {
      bind(...v) {
        values = v;
        return self;
      },
      async first() {
        return sqlite.prepare(sql).get(...values) ?? null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...values) };
      },
      async run() {
        return sqlite.prepare(sql).run(...values);
      },
    };
    return self;
  },
  async batch(items) {
    sqlite.exec("BEGIN");
    try {
      const r = [];
      for (const item of items) r.push(await item.run());
      sqlite.exec("COMMIT");
      return r;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
const service = new Service(db, { STAFF_INVITE: "test-only-invitation" });
const request = (cookie = "") =>
  new Request("http://localhost/api/action", { headers: { cookie } });
let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log("PASS " + name);
    passed++;
  } catch (e) {
    console.error("FAIL " + name);
    throw e;
  }
}
let teacher, other, researcher, student, sid, pid, studentKey, roster;
const act = (who, action, fields = {}) =>
  service.act(request(), { action, ...fields }, who);
async function register(username, role = "teacher") {
  const r = await act(null, "register", {
    username,
    password: "test-password-long",
    invite: "test-only-invitation",
    role,
  });
  return service.identity(request("lp=" + r.cookie));
}
await test("45 unique question drafts; all canonical answers score correctly", () => {
  assert.equal(bank.length, 45);
  assert.equal(new Set(bank.map((q) => q.id)).size, 45);
  for (const q of bank) assert.equal(score(q, q.answer).correct, 1);
  for (const stage of ["baseline", "immediate", "delayed"])
    assert.equal(bank.filter((q) => q.stage === stage).length, 10);
  assert.equal(bank.filter((q) => q.stage === "practice").length, 15);
});
await test("math normalization, fractions, roots, and wrong answers", () => {
  assert.equal(score(bank[0], "3, 2").correct, 1);
  assert.equal(score(bank[0], "x=2 or x=3").correct, 1);
  assert.equal(score(bank[5], "-2, 1/2").correct, 1);
  assert.equal(score(bank[0], "-2,-3").misconception, "Signs and roots");
  assert.equal(score(bank[0], "2, 4").correct, 0);
  assert.equal(numberValue("1/0"), null);
  assert.equal(numberValue("2+3"), null);
  assert.equal(score(bank[4], "4").correct, 0);
  assert.equal(
    brier([
      { correct: 1, confidence: 100 },
      { correct: 0, confidence: 100 },
    ]),
    0.5,
  );
});
await test("school invitation gate and password login", async () => {
  await assert.rejects(
    act(null, "register", { username: "bad", password: "bad", invite: "bad" }),
    /invitation/,
  );
  teacher = await register("teacher");
  other = await register("other");
  researcher = await register("researcher", "researcher");
  await assert.rejects(
    act(null, "login", { username: "teacher", password: "wrong" }),
    /incorrect/,
  );
  assert.ok(
    (
      await act(null, "login", {
        username: "teacher",
        password: "test-password-long",
      })
    ).cookie,
  );
});
await test("pilot approval gate and new session persistence", async () => {
  await assert.rejects(
    act(teacher, "create", {
      name: "Test",
      className: "Class",
      synthetic: false,
    }),
    /authorization/,
  );
  sid = (
    await act(teacher, "create", {
      name: "Integration cycle",
      className: "Class 10",
      synthetic: true,
      mode: "supervised",
      reviewMinutes: 1,
    })
  ).id;
  assert.equal((await service.state(teacher, sid)).selected.delay_days, 7);
});
await test("class isolation and researcher default deny", async () => {
  await assert.rejects(service.state(other, sid), /access/);
  await assert.rejects(service.export(other, sid), /access/);
  await assert.rejects(service.state(researcher, sid), /access/);
  await assert.rejects(
    act(other, "window", { sessionId: sid, stage: "baseline" }),
    /access/,
  );
});
await test("teacher edits invalidate approval and windows require approval", async () => {
  await assert.rejects(
    act(teacher, "window", { sessionId: sid, stage: "baseline" }),
    /approve/,
  );
  await act(teacher, "approve", { sessionId: sid });
  await act(teacher, "edit-question", {
    sessionId: sid,
    questionId: bank[0].id,
    prompt: bank[0].prompt,
    answer: bank[0].answer,
    explanation: bank[0].explanation,
    objective: bank[0].objective,
    difficulty: 1,
  });
  assert.equal((await service.state(teacher, sid)).selected.approved, 0);
  await act(teacher, "approve", { sessionId: sid });
});
await test("private student credentials and independent participant authentication", async () => {
  roster = (
    await act(teacher, "roster", {
      sessionId: sid,
      count: 2,
      allocation: "balanced",
    })
  ).roster;
  pid = roster[1].id;
  const s = (await service.state(teacher, sid)).selected;
  await assert.rejects(
    act(null, "join", {
      code: s.code,
      participant: roster[1].code,
      pin: "wrong",
    }),
    /incorrect/,
  );
  const r = await act(null, "join", {
    code: s.code,
    participant: roster[1].code,
    pin: roster[1].pin,
  });
  studentKey = r.cookie;
  student = await service.identity(request("lp=" + r.cookie));
  assert.equal(student.participant_id, pid);
  await assert.rejects(service.export(student, sid), /staff/);
});
await test("baseline questions omit keys, explanations and patterns; valid confidence required", async () => {
  await act(teacher, "window", {
    sessionId: sid,
    stage: "baseline",
    minutes: 20,
  });
  const r = await act(student, "start", { stage: "baseline" });
  assert.equal(r.questions.length, 5);
  for (const q of r.questions) {
    assert.equal(q.answer, undefined);
    assert.equal(q.patterns, undefined);
    assert.equal(q.explanation, undefined);
  }
  await assert.rejects(
    act(student, "submit", {
      stage: "baseline",
      answers: r.questions.map((q) => ({
        id: q.id,
        answer: "0",
        confidence: 101,
      })),
    }),
    /between/,
  );
  await act(student, "submit", {
    stage: "baseline",
    answers: r.questions.map((q) => ({
      id: q.id,
      answer: "0",
      confidence: 85,
      timeMs: 12000,
    })),
  });
  assert.equal((await service.state(student)).reports[0].withheld, true);
  assert.equal((await service.state(student)).reports[0].rows, undefined);
});
await test("duplicate submission and changed allocation are rejected", async () => {
  await assert.rejects(
    act(student, "submit", { stage: "baseline", answers: [] }),
    /already/,
  );
  await assert.rejects(
    act(teacher, "allocate", {
      sessionId: sid,
      participantId: pid,
      group: "A",
    }),
    /locked/,
  );
  await assert.rejects(
    act(teacher, "edit-question", { sessionId: sid, questionId: bank[0].id }),
    /locked/,
  );
});
await test("closing releases confidence, deterministic scores and misconceptions", async () => {
  await act(teacher, "window", { sessionId: sid, stage: "closed" });
  const r = (await service.state(student)).reports[0];
  assert.equal(r.rows[0].confidence, 85);
  assert.equal(r.rows[0].time_ms, 12000);
  assert.ok(r.rows[0].misconception);
  assert.equal(r.score, 0);
  assert.ok(r.rows[0].explanation);
  await assert.rejects(
    act(teacher, "window", { sessionId: sid, stage: "baseline" }),
    /released/,
  );
});
await test("guided study then parallel independent verification", async () => {
  await act(student, "learning");
  await act(teacher, "window", {
    sessionId: sid,
    stage: "immediate",
    minutes: 20,
  });
  const r = await act(student, "start", { stage: "immediate" });
  assert.ok(r.questions.every((q) => q.id.startsWith("immediate")));
  await act(student, "submit", {
    stage: "immediate",
    answers: r.questions.map((q, i) => ({
      id: q.id,
      answer: i === 0 ? "-3,-4" : bank.find((b) => b.id === q.id).answer,
      confidence: 90,
      timeMs: 15000,
    })),
  });
  assert.equal((await service.state(student)).practice.length, 0);
  await act(teacher, "window", { sessionId: sid, stage: "closed" });
  const state = await service.state(student);
  assert.equal(state.reports.find((r) => r.stage === "immediate").score, 80);
  assert.ok(state.practice.some((p) => p.concept === "Signs and roots"));
  assert.ok(state.practice.every((p) => !p.answer && !p.explanation));
});
await test("retrieval before reveal and enforced review duration", async () => {
  const state = await service.state(student);
  await assert.rejects(
    act(student, "practice", {
      questionId: state.practice[0].id,
      answer: "0",
      confidence: 50,
    }),
    /timer/,
  );
  await act(student, "review-start");
  for (const q of state.practice) {
    const r = await act(student, "practice", {
      questionId: q.id,
      answer: "0",
      confidence: 50,
    });
    assert.ok(r.explanation);
  }
  await assert.rejects(act(student, "review-complete"), /full/);
  await service.run(
    "UPDATE participants SET review_started=? WHERE id=?",
    Date.now() - 61000,
    pid,
  );
  await act(student, "review-complete");
  assert.ok((await service.state(student)).participant.reviewCompleted);
});
await test("seven-day schedule rejects early checks; synthetic override is safe", async () => {
  await act(teacher, "window", {
    sessionId: sid,
    stage: "delayed",
    minutes: 20,
  });
  await assert.rejects(act(student, "start", { stage: "delayed" }), /not due/);
  await act(teacher, "demo-due", { sessionId: sid });
  const r = await act(student, "start", { stage: "delayed" });
  await act(student, "submit", {
    stage: "delayed",
    answers: r.questions.map((q) => ({
      id: q.id,
      answer: bank.find((b) => b.id === q.id).answer,
      confidence: 75,
      timeMs: 14000,
    })),
  });
  await act(teacher, "window", { sessionId: sid, stage: "closed" });
  const live = (
    await act(teacher, "create", {
      name: "Pilot",
      className: "Pilot class",
      synthetic: false,
      schoolApproved: true,
    })
  ).id;
  await assert.rejects(
    act(teacher, "demo-due", { sessionId: live }),
    /only available/,
  );
});
await test("teacher report has persisted completed cycle and Brier score", async () => {
  const state = await service.state(teacher, sid);
  assert.equal(state.metrics.completed, 1);
  assert.equal(state.metrics.stages[2].score, 100);
  assert.ok(state.metrics.brier > 0);
  assert.equal(
    state.participants.find((p) => p.id === pid).responses.length,
    15,
  );
  const restored = new Service(db);
  assert.equal(
    (await restored.state(await restored.identity(request("lp=" + studentKey))))
      .reports.length,
    3,
  );
});
await test("explicit researcher grant allows scoped export and allocation", async () => {
  await act(teacher, "grant", { sessionId: sid, username: "researcher" });
  const csv = await service.export(researcher, sid);
  assert.ok(csv.includes("synthetic"));
  await assert.rejects(
    act(researcher, "delete", { sessionId: sid, confirm: "Integration cycle" }),
    /access/,
  );
  await act(researcher, "allocate", {
    sessionId: sid,
    participantId: roster[0].id,
    group: "B",
  });
});
await test("feedback, teacher workload, dropout and formula-safe CSV", async () => {
  await act(student, "feedback", { rating: 4, text: '=HYPERLINK("bad")' });
  await act(teacher, "evaluation", {
    sessionId: sid,
    setupMinutes: 5,
    interpretMinutes: 3,
    rating: 4,
    feedback: "Useful",
  });
  await act(teacher, "dropout", {
    sessionId: sid,
    participantId: roster[0].id,
    dropout: true,
  });
  const csv = await service.export(teacher, sid);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("missing_assessment"));
  assert.ok(csv.includes("teacher_setup_minutes"));
  assert.ok(!csv.includes(roster[1].pin));
  assert.ok(!csv.includes("pin_hash"));
  writeFileSync("docs/sample-synthetic-export.csv", csv);
});
await test("window expiry stops submissions and expired access codes cannot join", async () => {
  const p = roster[0];
  const raw = await service.cookie(null, p.id),
    who = await service.identity(request("lp=" + raw));
  await service.run(
    "UPDATE sessions SET stage=?,window_ends=? WHERE id=?",
    "baseline",
    Date.now() - 1,
    sid,
  );
  await assert.rejects(act(who, "start", { stage: "baseline" }), /window/);
  await service.run("UPDATE sessions SET code_expires=0 WHERE id=?", sid);
  const s = (await service.state(teacher, sid)).selected;
  await assert.rejects(
    act(null, "join", { code: s.code, participant: p.code, pin: p.pin }),
    /expired/,
  );
});
await test("demo records labeled synthetic; impersonation restricted to demo owner", async () => {
  const demo = await act(null, "demo");
  assert.ok(demo.demoStaff);
  const who = await service.identity(request("lp=" + demo.cookie));
  const state = await service.state(who, demo.id);
  assert.equal(state.selected.synthetic, 1);
  assert.equal(state.metrics.completed, 11);
  await assert.rejects(
    service.act(
      request(),
      { action: "demo-student", participantId: demo.demoStudent.id },
      teacher,
    ),
    /expired/,
  );
  const r = await service.act(
    request("lp_demo_staff=" + demo.demoStaff),
    { action: "demo-student", participantId: demo.demoStudent.id },
    who,
  );
  assert.ok(r.cookie);
  await assert.rejects(
    service.act(
      request("lp_demo_staff=" + demo.demoStaff),
      { action: "demo-student", participantId: pid },
      who,
    ),
    /not found/,
  );
});
await test("deletion removes associated records and invalidates student access", async () => {
  await assert.rejects(
    act(teacher, "delete", { sessionId: sid, confirm: "wrong" }),
    /confirm/,
  );
  await act(teacher, "delete", {
    sessionId: sid,
    confirm: "Integration cycle",
  });
  assert.equal(await service.identity(request("lp=" + studentKey)), null);
  assert.equal(
    (
      await service.all(
        "SELECT * FROM responses r JOIN attempts a ON a.id=r.attempt_id WHERE a.participant_id=?",
        pid,
      )
    ).length,
    0,
  );
  assert.equal(
    await service.one("SELECT * FROM feedback WHERE participant_id=?", pid),
    null,
  );
});
await test("baseline-adjusted regression recovers known association and guards singular samples", () => {
  const rows = [10, 20, 30, 40, 50, 60].map((baseline, i) => ({
    baseline,
    group: i % 2 ? "B" : "A",
    delayed: 20 + 0.5 * baseline + (i % 2 ? 8 : 0),
  }));
  assert.ok(Math.abs(baselineAdjusted(rows).difference - 8) < 1e-8);
  assert.equal(baselineAdjusted([]).difference, null);
  assert.equal(
    baselineAdjusted(rows.map((r) => ({ ...r, baseline: 20 }))).difference,
    null,
  );
});
let independentTeacher, classId, member, fullId;
const template = bank.filter(
  (q) => q.stage !== "practice" && Number(q.id.split("-").at(-1)) <= 5,
);
await test("email self-registration without invite; privileged role escalation denied", async () => {
  const publicService = new Service(db);
  const r = await publicService.act(
    request(),
    {
      action: "register",
      username: "newteacher@example.test",
      password: "a-long-test-password",
    },
    null,
  );
  independentTeacher = await service.identity(request("lp=" + r.cookie));
  assert.equal(independentTeacher.role, "teacher");
  assert.equal((await publicService.state(null)).registrationEnabled, true);
  for (const role of ["researcher", "admin"])
    await assert.rejects(
      act(null, "register", {
        username: role + "@example.test",
        password: "a-long-test-password",
        role,
      }),
      /invitation/,
    );
  assert.ok(
    (
      await act(null, "login", {
        username: "newteacher@example.test",
        password: "a-long-test-password",
      })
    ).cookie,
  );
});
await test("class creation, code joining, persistent member login and owner isolation", async () => {
  classId = (
    await act(independentTeacher, "create-class", {
      name: "Self-service class",
    })
  ).id;
  const c = (await service.state(independentTeacher)).classes.find(
    (c) => c.id === classId,
  );
  assert.ok(c.join_code);
  await assert.rejects(
    act(other, "rename-class", { classId, name: "stolen" }),
    /access/,
  );
  const r = await act(null, "join-class", {
    code: c.join_code,
    alias: "learner1",
    password: "my-private-learning-password",
    newMember: true,
  });
  member = await service.identity(request("lp=" + r.cookie));
  assert.equal((await service.state(member)).className, c.name);
  await assert.rejects(
    act(null, "join-class", {
      code: c.join_code,
      alias: "learner1",
      password: "incorrect-long-password",
      newMember: true,
    }),
    /incorrect/,
  );
  const returning = await act(null, "join-class", {
    code: c.join_code,
    alias: "learner1",
    password: "my-private-learning-password",
  });
  assert.ok(returning.cookie);
  assert.equal((await service.state(independentTeacher)).members.length, 1);
});
await test("reviewed assignment validates questions, parallel concepts and ownership", async () => {
  const payload = {
    classId,
    name: "Full cycle",
    objective: "Solve quadratic equations",
    checkType: "full",
    questions: template,
    reviewed: true,
    reviewMinutes: 1,
    setupMs: 120000,
  };
  await assert.rejects(act(other, "assign", payload), /access/);
  await assert.rejects(
    act(independentTeacher, "assign", { ...payload, reviewed: false }),
    /Review/,
  );
  await assert.rejects(
    act(independentTeacher, "assign", {
      ...payload,
      questions: template.filter((q) => q.stage !== "delayed"),
    }),
    /required stage/,
  );
  await assert.rejects(
    act(independentTeacher, "assign", {
      ...payload,
      questions: template.map((q) =>
        q.id === "baseline-01" ? { ...q, answer: "arbitrary text" } : q,
      ),
    }),
    /roots/,
  );
  fullId = (await act(independentTeacher, "assign", payload)).id;
  const state = await service.state(independentTeacher, fullId);
  assert.equal(state.selected.setup_minutes, 2);
  assert.equal(state.selected.workflow, "self-paced");
  assert.equal((await service.state(member)).assignments.length, 1);
  await assert.rejects(act(member, "open-check", { sessionId: sid }), /access/);
  await act(member, "open-check", { sessionId: fullId });
  member = await service.one("SELECT * FROM auth WHERE token=?", member.token);
});
await test("student draft survives reload; self-paced full cycle scores and releases per student", async () => {
  let r = await act(member, "start", { stage: "baseline" });
  assert.ok(
    r.questions.every((q) => !("answer" in q) && !("explanation" in q)),
  );
  await act(member, "save-draft", {
    stage: "baseline",
    answers: {
      [r.questions[0].id]: { answer: "-2, 3", confidence: 75, timeMs: 1000 },
    },
  });
  r = await act(member, "start", { stage: "baseline" });
  assert.equal(r.draft[r.questions[0].id].confidence, 75);
  const answer = async (stage, wrong = false) => {
    const a = await act(member, "start", { stage });
    await act(member, "submit", {
      stage,
      answers: a.questions.map((q, i) => ({
        id: q.id,
        answer:
          wrong && i === 0 ? "999" : template.find((t) => t.id === q.id).answer,
        confidence: 80,
        timeMs: 1000,
      })),
    });
  };
  await answer("baseline");
  await assert.rejects(
    act(member, "start", { stage: "immediate" }),
    /learning/,
  );
  await act(member, "learning");
  await answer("immediate", true);
  const state = await service.state(member);
  assert.equal(state.reports.find((r) => r.stage === "immediate").score, 80);
  assert.ok(state.practice.length > 0);
  assert.ok(
    state.attempts.find((a) => a.stage === "immediate").retentionDue >
      Date.now(),
  );
  await act(member, "review-start");
  for (const q of state.practice)
    await act(member, "practice", {
      questionId: q.id,
      answer: bank.find((t) => t.id === q.id).answer,
      confidence: 80,
    });
  await assert.rejects(act(member, "review-complete"), /full/);
  await service.run(
    "UPDATE participants SET review_started=? WHERE id=?",
    Date.now() - 61000,
    member.participant_id,
  );
  await act(member, "review-complete");
  await assert.rejects(act(member, "start", { stage: "delayed" }), /not due/);
  await service.run(
    "UPDATE attempts SET retention_due=? WHERE participant_id=? AND stage=?",
    Date.now() - 1,
    member.participant_id,
    "immediate",
  );
  await answer("delayed");
  const report = await service.state(independentTeacher, fullId);
  assert.equal(report.metrics.completed, 1);
  assert.equal(
    report.metrics.stages.find((s) => s.stage === "delayed").score,
    100,
  );
  assert.ok(
    (await service.export(independentTeacher, fullId)).includes(
      "teacher_setup_minutes",
    ),
  );
});
await test("quick and independent checks require only their own stage", async () => {
  for (const [checkType, stage] of [
    ["quick", "baseline"],
    ["independent", "immediate"],
  ]) {
    const id = (
      await act(independentTeacher, "assign", {
        classId,
        name: checkType,
        objective: "Check quadratic understanding",
        checkType,
        questions: template.filter((q) => q.stage === stage),
        reviewed: true,
      })
    ).id;
    await act(member, "open-check", { sessionId: id });
    member = await service.one(
      "SELECT * FROM auth WHERE token=?",
      member.token,
    );
    await assert.rejects(
      act(member, "start", {
        stage: stage === "baseline" ? "immediate" : "baseline",
      }),
      /not part/,
    );
    const r = await act(member, "start", { stage });
    await act(member, "submit", {
      stage,
      answers: r.questions.map((q) => ({
        id: q.id,
        answer: template.find((t) => t.id === q.id).answer,
        confidence: 70,
        timeMs: 100,
      })),
    });
    assert.equal(
      (await service.state(independentTeacher, id)).metrics.completed,
      1,
    );
    assert.equal((await service.state(member)).attempts[0].retentionDue, null);
  }
});
await test("new supervised checks preserve teacher windows and feedback withholding", async () => {
  const id = (
    await act(independentTeacher, "assign", {
      classId,
      name: "Supervised check",
      objective: "Solve quadratics",
      checkType: "quick",
      questions: template.filter((q) => q.stage === "baseline"),
      reviewed: true,
      mode: "supervised",
    })
  ).id;
  await act(member, "open-check", { sessionId: id });
  member = await service.one("SELECT * FROM auth WHERE token=?", member.token);
  await assert.rejects(act(member, "start", { stage: "baseline" }), /window/);
  await act(independentTeacher, "window", {
    sessionId: id,
    stage: "baseline",
    minutes: 20,
  });
  const r = await act(member, "start", { stage: "baseline" });
  await act(member, "submit", {
    stage: "baseline",
    answers: r.questions.map((q) => ({
      id: q.id,
      answer: template.find((t) => t.id === q.id).answer,
      confidence: 70,
      timeMs: 100,
    })),
  });
  assert.equal((await service.state(member)).reports[0].withheld, true);
  await act(independentTeacher, "window", { sessionId: id, stage: "closed" });
  assert.equal((await service.state(member)).reports[0].score, 100);
});
await test("teacher drafts persist privately across sessions and can be cleared", async () => {
  await act(independentTeacher, "save-check-draft", {
    draft: { classId, objective: "Saved objective", questions: [] },
  });
  assert.equal(
    JSON.parse((await act(independentTeacher, "templates")).draft).objective,
    "Saved objective",
  );
  assert.equal((await act(other, "templates")).draft, null);
  await assert.rejects(act(member, "save-check-draft", { draft: {} }), /staff/);
  await act(independentTeacher, "save-check-draft", { draft: null });
  assert.equal((await act(independentTeacher, "templates")).draft, null);
});
await test("password changes require current password and revoke other sessions", async () => {
  const old = await act(null, "login", {
    username: "newteacher@example.test",
    password: "a-long-test-password",
  });
  await assert.rejects(
    act(independentTeacher, "change-password", {
      currentPassword: "incorrect-password",
      password: "new-long-test-password",
    }),
    /incorrect/,
  );
  await act(independentTeacher, "change-password", {
    currentPassword: "a-long-test-password",
    password: "new-long-test-password",
  });
  assert.equal(await service.identity(request("lp=" + old.cookie)), null);
  await assert.rejects(
    act(null, "login", {
      username: "newteacher@example.test",
      password: "a-long-test-password",
    }),
    /incorrect/,
  );
  assert.ok(
    (
      await act(null, "login", {
        username: "newteacher@example.test",
        password: "new-long-test-password",
      })
    ).cookie,
  );
});
await test("additive migration preserves existing accounts, classes, sessions and responses", () => {
  const old = new DatabaseSync(":memory:");
  old.exec(readFileSync("drizzle/0000_loose_baron_strucker.sql", "utf8"));
  old.exec(
    "INSERT INTO users(id,username,password,role) VALUES('u','legacy','hash','teacher'); INSERT INTO classes(id,owner,name) VALUES('c','u','Existing class'); INSERT INTO sessions(id,owner,class_id,name,code,code_expires,mode,synthetic,questions,created) VALUES('s','u','c','Existing cycle','ABC',1,'supervised',0,'[]',1); INSERT INTO participants(id,session_id,code,pin_hash,study_group,created) VALUES('p','s','P001','hash','B',1); INSERT INTO attempts(id,participant_id,stage,started,submitted,score,mode,question_ids) VALUES('a','p','baseline',1,2,100,'supervised','[]'); INSERT INTO responses(id,attempt_id,question_id,concept,answer,correct,confidence,time_ms,classification) VALUES('r','a','q','concept','1',1,80,1000,'none');",
  );
  old.exec(readFileSync("drizzle/0001_small_sharon_ventura.sql", "utf8"));
  assert.equal(
    old.prepare("SELECT workflow FROM sessions WHERE id='s'").get().workflow,
    "legacy",
  );
  assert.equal(
    old.prepare("SELECT password FROM users WHERE id='u'").get().password,
    "hash",
  );
  assert.equal(
    old.prepare("SELECT score FROM attempts WHERE id='a'").get().score,
    100,
  );
  assert.equal(
    old.prepare("SELECT answer FROM responses WHERE id='r'").get().answer,
    "1",
  );
  old.close();
});
await build({
  entryPoints: [
    "lib/pilot/math.ts",
    "lib/pilot/curriculum.ts",
    "lib/pilot/diagnosis.ts",
    "lib/pilot/policy.ts",
  ],
  outdir: dir,
  bundle: true,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const { verify, rootSet } = await load("math.mjs");
const { items, concepts, itemById } = await load("curriculum.mjs");
const { diagnose } = await load("diagnosis.mjs");
const { decide } = await load("policy.mjs");
const attempt = (id, answer) => ({
  id: crypto.randomUUID(),
  itemId: id,
  answer,
  confidence: 80,
  verification: verify(itemById(id), answer),
  reasoning: null,
  elapsedMs: null,
  hintCount: 0,
  created: Date.now(),
});
await test("T1 exact factor and root equivalence; unsafe or unsupported inputs stay ungraded", () => {
  for (const q of items)
    assert.equal(verify(q, q.answer).status, "correct", q.id);
  assert.equal(verify(itemById("ds"), "(x+3)(x-4)").status, "correct");
  assert.equal(verify(itemById("ds"), "(x+4)(x-3)").status, "incorrect");
  assert.equal(verify(itemById("ds"), "(x+4)(x-3)-2x").status, "manual_review");
  assert.equal(verify(itemById("ds"), "x^2-x-12").status, "manual_review");
  assert.deepEqual(rootSet("x=4 or x=-3"), rootSet("-3,4"));
  for (const s of [
    "eval(1)",
    "Math.sqrt(2)",
    "x^999",
    "x/0",
    "x/(x+1)",
    "<script>",
    "x".repeat(201),
  ])
    assert.equal(verify(itemById("ds"), s).status, "manual_review");
});
await test("T2 M1 needs a distinct confirmatory probe; T3 M2 follows different evidence", () => {
  assert.equal(diagnose([attempt("ds", "(x+4)(x-3)")])[0].status, "possible");
  assert.equal(
    diagnose([attempt("ds", "(x+4)(x-3)"), attempt("ps1", "(x+5)(x-3)")])[0]
      .status,
    "supported",
  );
  assert.equal(
    diagnose([attempt("dz", "12"), attempt("pz1", "10")])[1].status,
    "supported",
  );
});
await test("T5 ambiguous, unsupported and conflicting evidence does not force a label", () => {
  assert.equal(
    diagnose([attempt("ds", "banana")])[0].status,
    "insufficient_evidence",
  );
  const aa = [
    ...items
      .filter((q) => q.phase === "diagnostic")
      .map((q) => attempt(q.id, q.id === "ds" ? "(x+4)(x-3)" : q.answer)),
    attempt("ps1", itemById("ps1").answer),
    attempt("ps2", itemById("ps2").answer),
  ];
  assert.equal(diagnose(aa)[0].status, "conflicting_evidence");
  assert.equal(decide(aa).kind, "teacher_review");
});
let pilotTeacher, pilotId, pilotEvidence, pdfId;
await test("T6 private PDF upload, extraction, review and class assignment", async () => {
  const d = await act(null, "pilot-demo");
  pilotTeacher = await service.identity(request("lp=" + d.cookie));
  const classes = (await service.state(pilotTeacher)).classes;
  const pdf = readFileSync("tests/fixtures/lesson.pdf").toString("base64");
  const m = await act(pilotTeacher, "pilot-material-upload", {
    name: "lesson.pdf",
    base64: pdf,
  });
  pdfId = m.id;
  assert.ok(m.text.includes("Factor"));
  assert.equal(m.base64, undefined);
  await assert.rejects(
    act(other, "pilot-material-download", { materialId: pdfId }),
  );
  await assert.rejects(
    act(pilotTeacher, "pilot-material-upload", {
      name: "bad.pdf",
      base64: Buffer.from("%PDF-1.4 /JavaScript (bad) %%EOF").toString(
        "base64",
      ),
    }),
  );
  await assert.rejects(
    act(pilotTeacher, "pilot-material-upload", {
      name: "bad.txt",
      base64: pdf,
    }),
  );
  await act(pilotTeacher, "pilot-material-review", {
    materialId: pdfId,
    objective: "Factor quadratics and verify roots.",
    concepts: concepts.map((c) => c.id),
  });
  pilotId = (
    await act(pilotTeacher, "pilot-assignment", {
      classId: classes[0].id,
      name: "Pilot test",
      reviewed: true,
      objective: "Factor quadratics and verify roots.",
      concepts: concepts.map((c) => c.id),
      materialId: pdfId,
    })
  ).id;
});
await test("T4 equal initial scores produce distinct first practice through response evidence", async () => {
  await act(pilotTeacher, "pilot-fixtures", { sessionId: pilotId });
  pilotEvidence = (
    await act(pilotTeacher, "pilot-state", { sessionId: pilotId })
  ).evidence;
  assert.equal(pilotEvidence.learners.length, 2);
  assert.deepEqual(
    pilotEvidence.learners.map((l) => l.diagnosticScore),
    [75, 75],
  );
  const first = pilotEvidence.learners.map(
    (l) =>
      l.decisionHistory.find(
        (d) => d.item_id && itemById(d.item_id).phase === "practice",
      ).item_id,
  );
  assert.equal(new Set(first).size, 2);
  for (const l of pilotEvidence.learners) {
    assert.equal(l.decision.kind, "complete");
    assert.equal(
      new Set(l.attempts.map((a) => a.itemId)).size,
      l.attempts.length,
    );
    assert.ok(l.attempts.length <= 16);
    assert.equal(
      l.decision.mastery.every((m) => m.status === "criterion_met"),
      true,
    );
  }
});
await test("T7 first answers, confidence, revision and reflection remain separate", async () => {
  const l = pilotEvidence.learners[0],
    who = { participant_id: l.participant_id };
  const a = l.attempts[0];
  await act(who, "pilot-revise", {
    attemptId: a.id,
    answer: itemById(a.itemId).answer,
  });
  await act(who, "pilot-reflect", {
    attemptId: a.id,
    reflection: "I checked the middle coefficient.",
  });
  const s = await act(who, "pilot-state");
  assert.equal(s.attempts[0].answer, a.answer);
  assert.equal(s.attempts[0].confidence, 85);
  assert.equal(
    s.events.find((e) => e.kind === "revision").data.confidence,
    null,
  );
  assert.equal(s.events.filter((e) => e.kind === "reflection").length, 1);
});
await test("T8 teacher override is scoped and audited", async () => {
  const l = pilotEvidence.learners[0];
  await assert.rejects(
    act(other, "pilot-override", {
      runId: l.id,
      misconception: "FACTOR_SIGN_ERROR",
      reviewAction: "reject",
      reason: "Not mine",
    }),
  );
  await act(pilotTeacher, "pilot-override", {
    runId: l.id,
    misconception: "FACTOR_SIGN_ERROR",
    reviewAction: "reject",
    reason: "Teacher explanation suggests a transcription slip.",
  });
  const state = await act(pilotTeacher, "pilot-state", { sessionId: pilotId });
  assert.equal(
    state.evidence.learners.find((r) => r.id === l.id).reviews[0].action,
    "reject",
  );
  assert.ok(
    sqlite
      .prepare(
        "SELECT id FROM pilot_audit WHERE entity_id=? AND action='diagnosis_reject'",
      )
      .get(l.id),
  );
});
await test("T9 external cohort import keeps missing scores; excludes synthetic exports by default", async () => {
  const c = await act(pilotTeacher, "pilot-cohort-create", {
    name: "Synthetic comparison",
  });
  await act(pilotTeacher, "pilot-evaluation-import", {
    cohortId: c.id,
    csv: "participant_id,condition,baseline,post,delayed,independent,source,assessment_date\nP001,learnproof_adaptive,40,70,,true,Teacher parallel form,2026-11-05\nP002,google_forms_teacher_feedback,40,60,50,true,Teacher parallel form,2026-11-05",
  });
  const r = await act(pilotTeacher, "pilot-evaluation-list", {
    cohortId: c.id,
  });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].delayed, null);
  assert.equal(
    (await act(pilotTeacher, "pilot-evaluation-export", { cohortId: c.id }))
      .excludedSynthetic,
    true,
  );
  assert.ok(
    (
      await act(pilotTeacher, "pilot-evaluation-export", {
        cohortId: c.id,
        includeSynthetic: true,
      })
    ).csv.includes("P001"),
  );
  await assert.rejects(act(other, "pilot-evaluation-list", { cohortId: c.id }));
  await act(pilotTeacher, "pilot-walkthrough-save", {
    task: "Review a hypothesis",
    completed: true,
    externalConsent: false,
  });
  assert.ok(
    !(
      await act(pilotTeacher, "pilot-walkthrough-export", { external: true })
    ).csv.includes("Review a hypothesis"),
  );
});
await test("T10 learner isolation, no future answer keys, private material deletion", async () => {
  await assert.rejects(
    act(
      { participant_id: pilotEvidence.learners[1].participant_id },
      "pilot-revise",
      { attemptId: pilotEvidence.learners[0].attempts[0].id, answer: "4" },
    ),
  );
  await assert.rejects(act(other, "pilot-state", { sessionId: pilotId }));
  await act(pilotTeacher, "pilot-material-delete", { materialId: pdfId });
  assert.equal(
    sqlite.prepare("SELECT id FROM pilot_materials WHERE id=?").get(pdfId),
    undefined,
  );
  assert.equal(
    sqlite
      .prepare("SELECT material_id FROM pilot_assignments WHERE session_id=?")
      .get(pilotId).material_id,
    null,
  );
});
await test("T7 practice hints, required confidence, stale submissions and reassessment protection", async () => {
  const l = pilotEvidence.learners[1];
  await act(pilotTeacher, "pilot-delete-run", {
    runId: l.id,
    confirm: "DELETE",
  });
  const who = { participant_id: l.participant_id };
  let current = await act(who, "pilot-state");
  assert.equal(current.current.answer, undefined);
  assert.equal(current.current.explanation, undefined);
  await assert.rejects(
    act(who, "pilot-hint", { decisionId: current.decisionId }),
  );
  await assert.rejects(
    act(who, "pilot-answer", { decisionId: current.decisionId, answer: "4" }),
  );
  let hinted = false;
  for (let n = 0; n < 16; n++) {
    current = await act(who, "pilot-state");
    if (!current.current) break;
    if (current.current.phase === "practice" && !hinted) {
      await act(who, "pilot-hint", { decisionId: current.decisionId });
      hinted = true;
      await assert.rejects(act(who, "pilot-hint", { decisionId: "stale" }));
    }
    if (current.current.phase === "mastery")
      await assert.rejects(
        act(who, "pilot-hint", { decisionId: current.decisionId }),
      );
    await act(who, "pilot-answer", {
      decisionId: current.decisionId,
      answer: itemById(current.current.id).answer,
      confidence: 70,
    });
    await assert.rejects(
      act(who, "pilot-answer", {
        decisionId: current.decisionId,
        answer: "4",
        confidence: 70,
      }),
    );
  }
  const result = await act(who, "pilot-state");
  assert.ok(hinted);
  assert.equal(result.attempts.filter((a) => a.hintCount === 1).length, 1);
  assert.equal(
    result.attempts.every((a) => a.reasoning === null),
    true,
  );
  assert.equal(result.decision.kind, "complete");
  assert.equal(
    (await act(pilotTeacher, "pilot-evidence-export", { sessionId: pilotId }))
      .excludedSynthetic,
    true,
  );
  assert.ok(
    (
      await act(pilotTeacher, "pilot-evidence-export", {
        sessionId: pilotId,
        includeSynthetic: true,
      })
    ).csv.includes("confidence_before_feedback"),
  );
});
await test("T6 unsupported/scanned PDF fallback and size ceiling", async () => {
  const m = await act(pilotTeacher, "pilot-material-upload", {
    name: "scan.pdf",
    base64: readFileSync("tests/fixtures/no-text.pdf").toString("base64"),
  });
  assert.equal(m.extractionStatus, "manual_entry_required");
  await assert.rejects(
    act(pilotTeacher, "pilot-material-upload", {
      name: "large.pdf",
      base64: Buffer.alloc(262145).toString("base64"),
    }),
  );
});
let ordinaryTeacher,
  classroomId,
  classroomAssessment,
  classroomBank,
  classroomStudents = [];
await test("Classroom authoring: teacher selects/edits supported questions and publishes an immutable assessment", async () => {
  ordinaryTeacher = await register("classroom-author@example.test");
  assert.equal(ordinaryTeacher.synthetic, 0);
  classroomId = (
    await act(ordinaryTeacher, "create-class", {
      name: "Classroom validation — synthetic answers",
    })
  ).id;
  const defaults = (await act(ordinaryTeacher, "pilot-state"))
    .authoringDefaults;
  const config = {
    variant: "custom",
    questions: defaults.map((q) =>
      q.id === "ds"
        ? { ...q, a: -9, b: 2 }
        : q.id === "dz"
          ? { ...q, a: 8, b: 3 }
          : q.id === "ms2"
            ? { ...q, a: -10, b: 3 }
            : q,
    ),
  };
  const preview = await act(ordinaryTeacher, "pilot-assessment-preview", {
    itemConfig: config,
  });
  classroomBank = preview.questions;
  assert.notEqual(
    classroomBank.find((q) => q.id === "ds").prompt,
    itemById("ds").prompt,
  );
  const draft = {
    classId: classroomId,
    name: "Teacher-authored quadratic assessment",
    concepts: concepts.map((c) => c.id),
    objective: "Factor and explain unfamiliar quadratics.",
    reviewed: true,
    synthetic: true,
    itemConfig: config,
  };
  await assert.rejects(
    act(ordinaryTeacher, "pilot-assignment", { ...draft, reviewHash: "stale" }),
    /Preview/,
  );
  classroomAssessment = (
    await act(ordinaryTeacher, "pilot-assignment", {
      ...draft,
      reviewHash: preview.reviewHash,
    })
  ).id;
  assert.deepEqual(
    JSON.parse(
      (await service.session(classroomAssessment, ordinaryTeacher)).questions,
    ),
    JSON.parse(JSON.stringify(classroomBank)),
  );
  const transfer = await act(ordinaryTeacher, "pilot-assessment-preview", {
    itemConfig: { variant: "transfer" },
  });
  assert.notDeepEqual(transfer.questions, classroomBank);
  const bad = {
    variant: "custom",
    questions: defaults.map((q) => (q.id === "ds" ? { ...q, a: 0 } : q)),
  };
  await assert.rejects(
    act(ordinaryTeacher, "pilot-assessment-preview", { itemConfig: bad }),
  );
  await assert.rejects(
    act(other, "pilot-assignment", {
      ...draft,
      reviewHash: preview.reviewHash,
    }),
  );
});
await test("Classroom enrollment: two ordinary accounts join one class and complete the same authored assessment", async () => {
  const c = (await service.state(ordinaryTeacher)).classes.find(
    (c) => c.id === classroomId,
  );
  for (let i = 0; i < 2; i++) {
    const joined = await act(null, "join-class", {
      code: c.join_code,
      alias: "CONTROLLED_" + i,
      password: "synthetic-classroom-test-password",
      newMember: true,
    });
    let who = await service.identity(request("lp=" + joined.cookie));
    assert.ok(who.member_id);
    assert.equal(who.participant_id, null);
    await act(who, "open-check", { sessionId: classroomAssessment });
    who = await service.identity(request("lp=" + joined.cookie));
    classroomStudents.push({ who, cookie: joined.cookie });
    for (let n = 0; n < 16; n++) {
      const s = await act(who, "pilot-state");
      if (!s.current) break;
      const q = classroomBank.find((q) => q.id === s.current.id);
      assert.equal(s.current.prompt, q.prompt);
      assert.equal(s.current.answer, undefined);
      let answer = q.answer;
      if (i === 0 && ["ds", "ps1"].includes(q.id))
        answer = q.answer.replace(
          /([+-])(\d+)/g,
          (_, sign, n) => (sign === "+" ? "-" : "+") + n,
        );
      if (i === 1 && ["dz", "pz1"].includes(q.id)) answer = q.patternAnswer;
      await act(who, "pilot-answer", {
        decisionId: s.decisionId,
        answer,
        confidence: 85,
        reasoning: "Controlled validation answer, not a research observation.",
      });
    }
  }
  const e = (
    await act(ordinaryTeacher, "pilot-state", {
      sessionId: classroomAssessment,
    })
  ).evidence;
  assert.equal(new Set(e.learners.map((l) => l.session_id)).size, 1);
  assert.deepEqual(
    e.learners.map((l) => l.diagnosticScore),
    [75, 75],
  );
  const sequences = e.learners.map((l) =>
    l.decisionHistory.filter((d) => d.item_id).map((d) => d.item_id),
  );
  for (const learner of e.learners) {
    const sequence = learner.decisionHistory.map((d) => d.sequence);
    assert.ok(sequence.every(Number.isInteger), "Evidence retains issued decision sequence numbers");
    assert.deepEqual(sequence, [...sequence].sort((a, b) => a - b));
  }
  assert.ok(sequences[0].includes("ps1") && !sequences[0].includes("pz1"));
  assert.ok(sequences[1].includes("pz1") && !sequences[1].includes("ps1"));
  assert.deepEqual(
    sequences.map((s) =>
      s.filter(
        (id) => classroomBank.find((q) => q.id === id).phase === "mastery",
      ),
    ),
    [
      ["ms1", "ms2"],
      ["mz1", "mz2"],
    ],
  );
  for (const [i, l] of e.learners.entries()) {
    assert.equal(l.decision.kind, "complete");
    assert.equal(l.decision.hypotheses[i].status, "supported");
    assert.equal(l.decision.hypotheses[i].strength, "repeated");
    assert.equal(
      l.decision.hypotheses[i].evidence.filter(
        (e) => e.direction === "supports",
      ).length,
      2,
    );
    const fresh = await service.identity(
      request("lp=" + classroomStudents[i].cookie),
    );
    assert.equal(
      (await service.state(fresh)).pilot.attempts.length,
      l.attempts.length,
    );
  }
  const first = e.learners.map((l) =>
    l.decisionHistory.find(
      (d) =>
        d.item_id &&
        classroomBank.find((q) => q.id === d.item_id).phase === "practice",
    ),
  );
  assert.deepEqual(
    first.map((d) => d.item_id),
    ["is1", "iz1"],
  );
  assert.notEqual(first[0].decision.reason, first[1].decision.reason);
  assert.notEqual(e.learners[0].decision.reason, e.learners[1].decision.reason);
  assert.equal(
    (
      await act(classroomStudents[0].who, "pilot-state", {
        sessionId: "another-session",
      })
    ).sessionId,
    classroomAssessment,
  );
  await assert.rejects(
    act(classroomStudents[0].who, "pilot-override", {
      runId: e.learners[0].id,
      misconception: "FACTOR_SIGN_ERROR",
      reviewAction: "approve",
      reason: "student escalation",
    }),
  );
  await assert.rejects(
    act(other, "pilot-state", { sessionId: classroomAssessment }),
  );
});
await test("Authored assessment handles missing and unexpected answers without fabricated diagnosis", async () => {
  const c = (await service.state(ordinaryTeacher)).classes.find(
    (c) => c.id === classroomId,
  );
  const joined = await act(null, "join-class", {
    code: c.join_code,
    alias: "UNEXPECTED",
    password: "synthetic-classroom-test-password",
    newMember: true,
  });
  let who = await service.identity(request("lp=" + joined.cookie));
  await act(who, "open-check", { sessionId: classroomAssessment });
  who = await service.identity(request("lp=" + joined.cookie));
  let s = await act(who, "pilot-state");
  await assert.rejects(
    act(who, "pilot-answer", {
      decisionId: s.decisionId,
      answer: "",
      confidence: 50,
    }),
  );
  assert.equal((await act(who, "pilot-state")).attempts.length, 0);
  for (let n = 0; n < 10; n++) {
    s = await act(who, "pilot-state");
    if (!s.current) break;
    const q = classroomBank.find((q) => q.id === s.current.id);
    await act(who, "pilot-answer", {
      decisionId: s.decisionId,
      answer: q.id === "ds" ? "unexpected notation" : q.answer,
      confidence: 50,
    });
  }
  s = await act(who, "pilot-state");
  assert.equal(s.decision.kind, "teacher_review");
  assert.equal(s.attempts[0].verification.status, "manual_review");
  const e = (
    await act(ordinaryTeacher, "pilot-state", {
      sessionId: classroomAssessment,
    })
  ).evidence;
  const l = e.learners.find((l) => l.participant_id === who.participant_id);
  assert.equal(l.diagnosticScore, null);
  assert.equal(l.decision.hypotheses[0].status, "insufficient_evidence");
});
await test("Classroom-sized evidence reads stay below D1's free request limit", async () => {
  const c = (await service.state(ordinaryTeacher)).classes.find(
    (c) => c.id === classroomId,
  );
  for (let i = 0; i < 30; i++) {
    const joined = await act(null, "join-class", {
      code: c.join_code,
      alias: "CLASS_SIZE_" + i,
      password: "synthetic-class-size-password",
      newMember: true,
    });
    let who = await service.identity(request("lp=" + joined.cookie));
    await act(who, "open-check", { sessionId: classroomAssessment });
    who = await service.identity(request("lp=" + joined.cookie));
    await act(who, "pilot-state");
  }
  const original = db.prepare;
  let queries = 0;
  db.prepare = function (sql) {
    queries++;
    return original.call(this, sql);
  };
  try {
    const result = await act(ordinaryTeacher, "pilot-state", {
      sessionId: classroomAssessment,
    });
    assert.ok(result.evidence.learners.length >= 30);
    assert.equal(
      result.evidence.learners.find((l) => l.code === "CONTROLLED_0")
        .diagnosticScore,
      75,
    );
    assert.ok(queries <= 12, `Dashboard made ${queries} queries`);
  } finally {
    db.prepare = original;
  }
});
await test("scaling: legacy export batches per-session queries and roster writes remain correct", async () => {
  const demo = await act(null, "demo");
  const who = await service.identity(request("lp=" + demo.cookie));
  prepares = 0;
  const csv = await service.export(who, demo.id);
  const exportPrepares = prepares;
  assert.ok(csv.includes("participant_code"));
  assert.ok(
    csv.split("\r\n").length > 100,
    "demo export should include per-response rows",
  );
  assert.ok(exportPrepares <= 6, `export made ${exportPrepares} prepare calls`);
  const rSession = (
    await act(teacher, "create", {
      name: "Roster batch",
      className: "Batch class",
      synthetic: true,
    })
  ).id;
  const rosterResult = await act(teacher, "roster", {
    sessionId: rSession,
    count: 6,
    allocation: "balanced",
  });
  assert.deepEqual(
    rosterResult.roster.map((p) => p.code),
    ["P001", "P002", "P003", "P004", "P005", "P006"],
  );
  assert.equal(new Set(rosterResult.roster.map((p) => p.id)).size, 6);
  assert.deepEqual(
    rosterResult.roster.map((p) => p.group),
    ["A", "B", "A", "B", "A", "B"],
  );
  const rows = await service.all(
    "SELECT code,pin_hash FROM participants WHERE session_id=? ORDER BY code",
    rSession,
  );
  assert.equal(rows.length, 6);
  assert.ok(
    rows.every(
      (r) => r.pin_hash && !r.pin_hash.includes(rosterResult.roster[0].pin),
    ),
  );
});
await test("scaling: pilot evidence pagination clamps pages and preserves full export", async () => {
  const first = await act(pilotTeacher, "pilot-state", {
    sessionId: pilotId,
    learnerLimit: 1,
    learnerOffset: 0,
  });
  assert.equal(first.evidence.totalLearners, 2);
  assert.equal(first.evidence.limit, 1);
  assert.equal(first.evidence.offset, 0);
  assert.equal(first.evidence.hasMore, true);
  assert.equal(first.evidence.learners.length, 1);
  const second = await act(pilotTeacher, "pilot-state", {
    sessionId: pilotId,
    learnerLimit: 1,
    learnerOffset: 1,
  });
  assert.equal(second.evidence.hasMore, false);
  assert.equal(second.evidence.offset, 1);
  assert.equal(second.evidence.learners.length, 1);
  assert.notEqual(
    second.evidence.learners[0].id,
    first.evidence.learners[0].id,
  );
  const clamped = await act(pilotTeacher, "pilot-state", {
    sessionId: pilotId,
    learnerLimit: 9999,
  });
  assert.equal(clamped.evidence.limit, 200);
  assert.equal(clamped.evidence.learners.length, 2);
  const exported = await act(pilotTeacher, "pilot-evidence-export", {
    sessionId: pilotId,
    includeSynthetic: true,
  });
  assert.ok(exported.csv.includes(first.evidence.learners[0].code));
  assert.ok(exported.csv.includes(second.evidence.learners[0].code));
});
await test("AI features fall back offline without fetching when no API key is configured", async () => {
  const realFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls++;
    throw new Error("AI fetch should not run when AI is not configured");
  };
  try {
    const learner = pilotEvidence.learners[1];
    const student = { participant_id: learner.participant_id };
    const plan = await act(student, "pilot-ai-plan");
    assert.equal(plan.source, "fallback");
    assert.equal(plan.cached, false);
    assert.ok(plan.plan.summary.length > 10);
    assert.ok(plan.plan.steps.length >= 2 && plan.plan.steps.length <= 4);
    assert.match(plan.plan.caveat, /not a diagnosis/i);
    const plan2 = await act(student, "pilot-ai-plan");
    assert.equal(plan2.cached, true);
    assert.equal(plan2.source, "fallback");
    assert.equal(plan2.plan.summary, plan.plan.summary);

    const insights = await act(pilotTeacher, "pilot-ai-insights", {
      sessionId: pilotId,
    });
    assert.equal(insights.source, "fallback");
    assert.equal(insights.cached, false);
    assert.ok(insights.insights.findings.length >= 3);
    assert.ok(insights.insights.nextSteps.length >= 3);
    assert.match(insights.insights.caveat, /not diagnoses/i);
    const insights2 = await act(pilotTeacher, "pilot-ai-insights", {
      sessionId: pilotId,
    });
    assert.equal(insights2.cached, true);
    assert.equal(insights2.source, "fallback");

    const workspace = await act(pilotTeacher, "pilot-state");
    assert.equal(workspace.aiConfigured, false);
    const suggested = await act(pilotTeacher, "pilot-ai-suggest", {
      objective: "Factor quadratics and verify roots.",
      current: workspace.authoringDefaults,
    });
    assert.equal(suggested.source, "fallback");
    assert.equal(suggested.questions.length, 11);
    assert.notDeepEqual(suggested.questions, workspace.authoringDefaults);
    const preview = await act(pilotTeacher, "pilot-assessment-preview", {
      itemConfig: { variant: "custom", questions: suggested.questions },
    });
    assert.ok(preview.questions.length > 0);
    assert.ok(preview.reviewHash);
    const suggested2 = await act(pilotTeacher, "pilot-ai-suggest", {
      objective: "Factor quadratics and verify roots.",
      current: workspace.authoringDefaults,
    });
    assert.equal(suggested2.cached, true);
    assert.equal(suggested2.source, "fallback");
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});
await test("AI-backed hint, plan, insights and suggestions validate output, honor privacy boundaries and cache", async () => {
  const realFetch = globalThis.fetch;
  const aiService = new Service(db, {
    STAFF_INVITE: "test-only-invitation",
    AI_API_KEY: "test-key",
    AI_BASE_URL: "https://ai.example.test/v1",
    AI_MODEL: "test-model",
    AI_TIMEOUT_MS: 1000,
  });
  const aiAct = (who, action, fields = {}) =>
    aiService.act(request(), { action, ...fields }, who);
  const calls = [];
  let reply = null;
  globalThis.fetch = async (url, init = {}) => {
    const raw = String(init.body);
    const body = JSON.parse(raw);
    const call = { url: String(url), init, body, raw };
    calls.push(call);
    if (!reply) throw new Error("Unexpected AI call");
    const content = reply(call);
    if (content instanceof Response) return content;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content:
                typeof content === "string" ? content : JSON.stringify(content),
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  try {
    const demo = await aiAct(null, "pilot-demo");
    const aiTeacher = await aiService.identity(request("lp=" + demo.cookie));
    const cls = (await aiService.state(aiTeacher)).classes[0];
    const aiPilotId = (
      await aiAct(aiTeacher, "pilot-assignment", {
        classId: cls.id,
        name: "AI pilot",
        reviewed: true,
        objective: "Factor quadratics and verify roots.",
        concepts: concepts.map((c) => c.id),
      })
    ).id;
    const alias = "AI_LEARNER_1";
    const joined = await aiAct(null, "join-class", {
      code: cls.join_code,
      alias,
      password: "ai-learner-secret-password",
      newMember: true,
    });
    let studentWho = await aiService.identity(request("lp=" + joined.cookie));
    await aiAct(studentWho, "open-check", { sessionId: aiPilotId });
    studentWho = await aiService.identity(request("lp=" + joined.cookie));
    assert.ok(studentWho.participant_id);
    const reverseSigns = (answer) =>
      answer.replace(/([+-])(\d+)/g, (_, sign, n) =>
        (sign === "+" ? "-" : "+") + n,
      );
    let state = await aiAct(studentWho, "pilot-state");
    assert.equal(state.aiConfigured, true);
    for (
      let step = 0;
      step < 16 &&
      state.current &&
      state.current.phase !== "practice";
      step++
    ) {
      const item = itemById(state.current.id);
      const answer = ["ds", "ps1"].includes(item.id)
        ? reverseSigns(item.answer)
        : item.answer;
      await aiAct(studentWho, "pilot-answer", {
        decisionId: state.decisionId,
        answer,
        confidence: 80,
      });
      state = await aiAct(studentWho, "pilot-state");
    }
    assert.equal(state.current.phase, "practice");
    const practiceItem = itemById(state.current.id);
    const decisionId = state.decisionId;

    reply = () => ({
      hint: "Look at how the sign of each constant changes the middle term when you expand.",
    });
    const hint1 = await aiAct(studentWho, "pilot-ai-hint", { decisionId });
    assert.equal(hint1.source, "ai");
    assert.equal(
      hint1.hint,
      "Look at how the sign of each constant changes the middle term when you expand.",
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://ai.example.test/v1/chat/completions");
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.authorization, "Bearer test-key");
    assert.equal(calls[0].body.model, "test-model");
    assert.ok(calls[0].raw.includes("Factor signs"));
    assert.ok(!calls[0].raw.includes(alias));
    assert.ok(!calls[0].raw.includes(aiTeacher.username));
    assert.ok(!calls[0].raw.includes(practiceItem.answer));
    state = await aiAct(studentWho, "pilot-state");
    assert.equal(state.aiHints.length, 1);
    assert.equal(state.aiHints[0].source, "ai");
    assert.equal(state.aiHintLimit, 2);

    reply = () => ({
      hint: `The final answer is ${practiceItem.answer}.`,
    });
    const hint2 = await aiAct(studentWho, "pilot-ai-hint", { decisionId });
    assert.equal(hint2.source, "fallback");
    assert.ok(!hint2.hint.includes(practiceItem.answer));
    assert.equal(calls.length, 2);
    state = await aiAct(studentWho, "pilot-state");
    assert.equal(state.aiHints.length, 2);
    assert.equal(state.aiHints[1].source, "fallback");
    await assert.rejects(
      aiAct(studentWho, "pilot-ai-hint", { decisionId }),
      /limit/i,
    );
    assert.equal(calls.length, 2);

    await aiAct(studentWho, "pilot-answer", {
      decisionId,
      answer: practiceItem.answer,
      confidence: 80,
    });
    state = await aiAct(studentWho, "pilot-state");
    while (state.current) {
      const item = itemById(state.current.id);
      await aiAct(studentWho, "pilot-answer", {
        decisionId: state.decisionId,
        answer: item.answer,
        confidence: 80,
      });
      state = await aiAct(studentWho, "pilot-state");
    }
    assert.equal(state.decision.kind, "complete");
    assert.equal(
      state.attempts.find((a) => a.itemId === practiceItem.id).hintCount,
      2,
    );

    reply = () => ({
      summary:
        "You finished the reassessment; keep retrieval active with mixed problems.",
      steps: [
        "Check the sign of the middle coefficient after expanding.",
        "Solve one fresh quadratic without hints.",
        "Explain why each root makes a factor zero.",
      ],
    });
    const beforePlan = calls.length;
    const plan = await aiAct(studentWho, "pilot-ai-plan");
    assert.equal(plan.source, "ai");
    assert.equal(plan.cached, false);
    assert.equal(plan.plan.steps.length, 3);
    assert.match(plan.plan.caveat, /not a diagnosis/i);
    assert.equal(calls.length, beforePlan + 1);
    const planRaw = calls.at(-1).raw;
    assert.ok(!planRaw.includes(alias));
    assert.ok(!planRaw.includes(aiTeacher.username));
    assert.ok(!planRaw.includes(practiceItem.answer));
    const plan2 = await aiAct(studentWho, "pilot-ai-plan");
    assert.equal(plan2.cached, true);
    assert.equal(plan2.source, "ai");
    assert.equal(calls.length, beforePlan + 1);

    reply = () => ({
      headline:
        "One learner completed the reassessment; keep checking sign reasoning.",
      findings: [
        "One learner completed the assigned reassessment path.",
        "Factor-sign evidence was observed during practice.",
        "Hint use was recorded during the practice item.",
      ],
      nextSteps: [
        "Review the sign of the middle coefficient in a fresh example.",
        "Reassess with unfamiliar items under the same conditions.",
        "Check whether hints were needed before claiming mastery.",
      ],
    });
    const beforeInsights = calls.length;
    const insights = await aiAct(aiTeacher, "pilot-ai-insights", {
      sessionId: aiPilotId,
    });
    assert.equal(insights.source, "ai");
    assert.equal(insights.cached, false);
    assert.equal(insights.insights.findings.length, 3);
    assert.equal(insights.insights.nextSteps.length, 3);
    assert.equal(calls.length, beforeInsights + 1);
    const insightRaw = calls.at(-1).raw;
    assert.ok(!insightRaw.includes(alias));
    assert.ok(!insightRaw.includes(aiTeacher.username));
    assert.ok(!insightRaw.includes(practiceItem.answer));
    assert.ok(insightRaw.includes("policyVersion"));
    const insights2 = await aiAct(aiTeacher, "pilot-ai-insights", {
      sessionId: aiPilotId,
    });
    assert.equal(insights2.cached, true);
    assert.equal(calls.length, beforeInsights + 1);

    const defaults = (await aiAct(aiTeacher, "pilot-state"))
      .authoringDefaults;
    const fresh = [
      { id: "ds", a: -9, b: 2 },
      { id: "dz", a: 8, b: 3 },
      { id: "ps1", a: -4, b: 1 },
      { id: "ps2", a: -7, b: 3 },
      { id: "pz1", a: 4, b: 1 },
      { id: "is1", a: 5, b: -1 },
      { id: "is2", a: -5, b: 2 },
      { id: "iz2", a: 4, b: 3 },
      { id: "ms1", a: -9, b: 4 },
      { id: "ms2", a: -10, b: 3 },
      { id: "mz1", a: 7, b: 4 },
    ];
    reply = () => ({
      questions: fresh,
      rationale: "Fresh constants keep reassessment equations distinct.",
    });
    const beforeSuggest = calls.length;
    const suggested = await aiAct(aiTeacher, "pilot-ai-suggest", {
      objective: "Factor unfamiliar quadratics.",
      current: defaults,
    });
    assert.equal(suggested.source, "ai");
    assert.equal(suggested.cached, false);
    assert.equal(suggested.questions.length, 11);
    assert.equal(
      suggested.rationale,
      "Fresh constants keep reassessment equations distinct.",
    );
    assert.equal(calls.length, beforeSuggest + 1);
    assert.ok(!calls.at(-1).raw.includes(alias));
    const preview = await aiAct(aiTeacher, "pilot-assessment-preview", {
      itemConfig: { variant: "custom", questions: suggested.questions },
    });
    assert.ok(preview.reviewHash);
    const previewFresh = await aiAct(aiTeacher, "pilot-assessment-preview", {
      itemConfig: { variant: "custom", questions: fresh },
    });
    assert.equal(previewFresh.reviewHash, preview.reviewHash);
    const suggestedCached = await aiAct(aiTeacher, "pilot-ai-suggest", {
      objective: "Factor unfamiliar quadratics.",
      current: defaults,
    });
    assert.equal(suggestedCached.cached, true);
    assert.equal(calls.length, beforeSuggest + 1);

    reply = () => ({
      questions: defaults.map((q) => ({ id: q.id, a: 0, b: 0 })),
      rationale: "invalid",
    });
    const fallback = await aiAct(aiTeacher, "pilot-ai-suggest", {
      objective: "Use a different objective for zeros.",
      current: defaults,
    });
    assert.equal(fallback.source, "fallback");
    assert.equal(fallback.questions.length, 11);
    assert.notDeepEqual(fallback.questions, defaults);
    const fallbackPreview = await aiAct(aiTeacher, "pilot-assessment-preview", {
      itemConfig: { variant: "custom", questions: fallback.questions },
    });
    assert.ok(fallbackPreview.reviewHash);
  } finally {
    globalThis.fetch = realFetch;
  }
});
console.log(
  `\n${passed} tests passed. Database: temporary local SQLite. No real participants used.`,
);


for (const fixture of subjects) {
  await test(`${fixture.subject}: equal scores, distinct evidence and delayed items; uncertain fallback; isolated class/results`, async () => {
    const owner = await register(`generic-${fixture.subject.toLowerCase()}`);
    const cls = await act(owner, "create-class", { name: `Fictional ${fixture.subject}` });
    const questions = questionsFor(fixture);
    const payload = { classId: cls.id, name: `${fixture.subject} retention`, objective: fixture.objective, checkType: "full", questions, reviewed: true, reviewMinutes: 1 };
    await assert.rejects(act(null, "assign", payload), /sign in|staff|account|access/i);
    await assert.rejects(act(owner, "assign", { ...payload, questions: questions.filter((q) => q.id !== questions[2].id) }), /shared retention/);
    await assert.rejects(act(owner, "assign", { ...payload, questions: questions.filter((q) => q.id !== questions[4].id) }), /each mapped/);
    await assert.rejects(act(owner, "assign", { ...payload, questions: questions.map((q, i) => i === 1 ? { ...q, patterns: { A: "Correct answer is not evidence" } } : q) }), /incorrect multiple-choice/);
    await assert.rejects(act(owner, "assign", { ...payload, questions: questions.map((q, i) => i === 1 ? { ...q, kind: "essay" } : q) }), /Invalid/);
    const assigned = await act(owner, "assign", payload);
    const classRow = (await service.state(owner)).classes.find((c) => c.id === cls.id);
    const allKeys = (await service.state(owner, assigned.id)).selected.questions;
    assert.ok(allKeys.every((q) => q.concept === fixture.concept));
    const results = [];
    for (const [idx, wrong] of ["B", "C", "D", "A"].entries()) {
      const joined = await act(null, "join-class", { code: classRow.join_code, alias: `fictional-${idx}`, password: "synthetic-password-123", newMember: true });
      let learner = await service.identity(request("lp=" + joined.cookie));
      await act(learner, "open-check", { sessionId: assigned.id });
      learner = await service.one("SELECT * FROM auth WHERE token=?", learner.token);
      for (const stage of ["baseline", "immediate"]) {
        const started = await act(learner, "start", { stage });
        assert.ok(started.questions.every((q) => !("answer" in q) && !("patterns" in q) && !("retentionTargets" in q)));
        await act(learner, "submit", { stage, answers: started.questions.map((q) => ({ id: q.id, answer: stage === "immediate" ? wrong : "A", confidence: 60, timeMs: 1000 })) });
        if (stage === "baseline") {
          const material = await act(learner, "learning");
          assert.deepEqual(Object.keys(material.materials), [fixture.concept]);
        }
      }
      const state = await service.state(learner);
      const report = state.reports.find((r) => r.stage === "immediate");
      assert.equal(report.rows[0].classification, idx < 2 ? "matched-pattern" : idx === 2 ? "concept-needs-review" : "none");
      if (idx < 2) assert.equal(report.rows[0].misconception, fixture.labels[idx]);
      await act(learner, "review-start");
      for (const q of state.practice) await act(learner, "practice", { questionId: q.id, answer: allKeys.find((key) => key.id === q.id).answer, confidence: 70 });
      await service.run("UPDATE participants SET review_started=? WHERE id=?", Date.now() - 61000, learner.participant_id);
      await act(learner, "review-complete");
      await assert.rejects(act(learner, "start", { stage: "delayed" }), /not due/);
      await service.run("UPDATE attempts SET retention_due=1 WHERE participant_id=? AND stage='immediate'", learner.participant_id);
      const delayed = await act(learner, "start", { stage: "delayed" });
      const ids = delayed.questions.map((q) => q.id);
      assert.deepEqual(ids, idx < 2 ? [questions[2].id, questions[idx + 3].id] : [questions[2].id]);
      await act(learner, "save-draft", { stage: "delayed", answers: { [ids[0]]: { answer: "A", confidence: 70 }, [questions[1].id]: { answer: "A", confidence: 70 } } });
      const resumed = await act(learner, "start", { stage: "delayed" });
      assert.deepEqual(resumed.questions, delayed.questions);
      assert.deepEqual(Object.keys(resumed.draft), [ids[0]]);
      await assert.rejects(act(learner, "submit", { stage: "delayed", answers: [{ id: "not-assigned", answer: "A", confidence: 70 }] }), /every question|missing/);
      await act(learner, "submit", { stage: "delayed", answers: ids.map((id) => ({ id, answer: "A", confidence: 70, timeMs: 1000 })) });
      assert.equal((await service.state(learner)).reports.find((r) => r.stage === "delayed").score, 100);
      results.push({ score: report.score, ids });
    }
    assert.equal(results[0].score, results[1].score);
    assert.notDeepEqual(results[0].ids, results[1].ids);
    assert.equal((await service.state(owner, assigned.id)).metrics.completed, 4);
    console.log("GENERIC_EVIDENCE", fixture.subject, JSON.stringify(results));
  });
}
await test("Priority 2: recovery fails closed without a verified email delivery provider", async () => {
  for (const username of ["teacher", "nonexistent@example.invalid"])
    await assert.rejects(act(null, "request-password-reset", {username}), /not yet available/);
  await assert.rejects(act(null, "reset-password", {token: "made-up", password: "new-password-long"}), /not yet available/);
  assert.equal((await service.one("SELECT COUNT(*) AS n FROM email_tokens")).n, 0);
});
await test("Priority 2: private banks are private, public sharing is explicit and edits require ownership", async () => {
  const body = {name: "Fictional questions", questions: [bank[0]], visibility: "private"};
  const {bankId} = await act(teacher, "save-question-bank", body);
  assert.ok((await act(teacher, "list-question-banks")).banks.some(b => b.id === bankId));
  assert.ok(!(await act(other, "list-question-banks")).banks.some(b => b.id === bankId));
  await assert.rejects(act(other, "save-question-bank", {...body, bankId}), /not found/);
  await assert.rejects(act(other, "import-question-bank", {bankId}), /not found/);
  await act(teacher, "save-question-bank", {...body, bankId, visibility: "public"});
  assert.ok((await act(other, "list-question-banks")).banks.some(b => b.id === bankId));
  assert.deepEqual(JSON.parse((await act(other, "import-question-bank", {bankId})).questions[0]), JSON.parse(JSON.stringify(bank[0])));
  await assert.rejects(act(researcher, "save-question-bank", body), /Only teachers/);
});
await test("Priority 2: repeated CSV imports create unique credentials; invalid input does not partially import", async () => {
  const {id: testSid} = await act(teacher, "create", {className: "Fictional class", name: "CSV verification", synthetic: true});
  const first = await act(teacher, "bulk-import-participants", {sessionId: testSid, csv: "alias\nlearner01\nlearner02"});
  const second = await act(teacher, "bulk-import-participants", {sessionId: testSid, csv: "alias\nlearner03"});
  assert.deepEqual([...first.imported, ...second.imported].map(p => p.code), ["P001", "P002", "P003"]);
  assert.equal(first.imported[0].alias, "learner01");
  assert.ok(first.imported[0].pin);
  await assert.rejects(act(teacher, "bulk-import-participants", {sessionId: testSid, csv: "alias\nlearner04\ninvalid alias"}), /valid anonymous aliases/);
  assert.equal((await service.one("SELECT COUNT(*) AS n FROM participants WHERE session_id=?", testSid)).n, 3);
  await assert.rejects(act(other, "bulk-import-participants", {sessionId: testSid, csv: "alias\nlearner04"}), /access/);
});
await test("Priority 2: randomized question order persists across resume and time accommodation is owner-scoped", async () => {
  const {id: testSid} = await act(teacher, "create", {className: "Fictional class", name: "Shuffle test", synthetic: true, shuffle: true});
  await service.run("UPDATE sessions SET workflow='self-paced',check_type='quick',approved=1,time_limit=10 WHERE id=?", testSid);
  const {roster: assigned} = await act(teacher, "roster", {sessionId:testSid,count:1,allocation:"all-b"});
  const p = assigned[0];
  await assert.rejects(act(other,"set-participant-accommodation",{sessionId:testSid,participantId:p.id,timeMultiplier:1.5}), /access/);
  await act(teacher,"set-participant-accommodation",{sessionId:testSid,participantId:p.id,timeMultiplier:1.5});
  const student = {participant_id:p.id};
  const first = await act(student,"start",{stage:"baseline"});
  const second = await act(student,"start",{stage:"baseline"});
  assert.deepEqual(first.questions,second.questions);
  assert.ok(Math.abs(first.windowEnds - Date.now() - 15 * 60_000) < 2000);
  assert.equal(first.windowEnds,second.windowEnds);
  const rows = await service.export(teacher,testSid,"json");
  assert.ok(Array.isArray(rows) && rows[0].participant_code === p.code);
  assert.ok(!JSON.stringify(rows).includes(p.pin));
  const {resultsPdf} = await load("results-pdf.mjs");
  const pdf = new TextDecoder().decode(resultsPdf(rows));
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF\n"));
  assert.ok(pdf.includes("Participants: 1"));
  assert.ok(!pdf.includes(p.pin));
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
});
console.log(`TOTAL ${passed} tests passed including generic retention regressions`);

sqlite.close();
