import { build } from "esbuild";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "learnproof-tests-"));
await build({
  entryPoints: ["lib/service.ts", "lib/content.ts"],
  outdir: dir,
  bundle: true,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const { Service } = await import(join(dir, "service.mjs"));
const { bank, score, brier, numberValue, baselineAdjusted } = await import(
  join(dir, "content.mjs")
);
const sqlite = new DatabaseSync(join(dir, "test.sqlite"));
for (const f of readdirSync("drizzle")
  .filter((f) => f.endsWith(".sql"))
  .sort())
  sqlite.exec(readFileSync("drizzle/" + f, "utf8"));
const db = {
  prepare(sql) {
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
console.log(
  `\n${passed} tests passed. Database: temporary local SQLite. No real participants used.`,
);
sqlite.close();
