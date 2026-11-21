import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const { chromium } = await import(
  process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? "playwright"
);
const { default: AxeBuilder } = await import(
  process.env.LEARNPROOF_AXE_MODULE ?? "@axe-core/playwright"
);
const base = process.env.TEST_URL ?? "http://127.0.0.1:5174";
const url = new URL(base),
  local = ["localhost", "127.0.0.1"].includes(url.hostname);
if (
  !local &&
  !(
    process.env.ALLOW_HOSTED_CLASSROOM_QA === "1" &&
    [
      "learnproof-nine.vercel.app",
      "learnproof-pilot-hjw.dreamymug4.chatgpt.site",
      process.env.TEST_AUTHORIZED_HOST,
    ].includes(url.hostname)
  )
)
  throw Error("Use localhost or explicitly authorized LearnProof hosts.");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
// A deployment share URL is supplied in memory only for protected preview QA.
const accessUrl = process.env.TEST_ACCESS_URL;
if (accessUrl && new URL(accessUrl).origin !== url.origin)
  throw Error("Preview authorization must match the exact test origin.");
const newContext = async (options = {}) => {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(60000);
  context.setDefaultNavigationTimeout(60000);
  if (accessUrl) {
    const response = await context.request.get(accessUrl);
    if (!response.ok()) throw Error("Preview authorization failed.");
  }
  return context;
};
const teacherContext = await newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  teacher = await teacherContext.newPage();
const contexts = [teacherContext],
  errors = [];
teacher.on("pageerror", (e) => errors.push(e.message));
const out = process.env.TEST_OUTPUT_DIR ?? "outputs/classroom/";
mkdirSync(out, { recursive: true });
const runId = Date.now().toString(36),
  password = crypto.randomUUID(),
  assessmentName = "Teacher authored validation " + runId;
const request = async (context, action, fields = {}) => {
  const response = await context.request.post(base + "/api/action", {
    data: { action, ...fields },
  });
  const body = await response.json();
  assert.ok(response.ok(), JSON.stringify(body));
  return body;
};
const state = async (context, session = "") =>
  await (
    await context.request.get(
      base + "/api/state" + (session ? "?session=" + session : ""),
    )
  ).json();
const answers = [];
try {
  const preflight = await (
    await teacherContext.request.get(base + "/api/state")
  ).json();
  assert.equal(
    preflight.assessmentVersion,
    "classroom-2027.2",
    "The classroom backend has not been deployed. No test accounts created.",
  );
  assert.equal(
    (await teacherContext.request.get(base + "/api/export")).status(),
    401,
  );
  assert.equal(
    (
      await teacherContext.request.post(base + "/api/action", {
        headers: { origin: "https://unrelated.example" },
        data: { action: "register" },
      })
    ).status(),
    403,
  );
  await teacher.goto(base + "/?view=register");
  await teacher
    .getByLabel("Email address")
    .fill("classroom-validation-" + runId + "@example.test");
  await teacher.getByLabel("Password", { exact: true }).fill(password);
  await teacher
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await teacher.getByRole("button", { name: "Classes", exact: true }).click();
  await teacher
    .getByLabel("Class name", { exact: true })
    .fill("Teacher created class " + runId);
  await teacher
    .getByRole("button", { name: "Create class", exact: true })
    .click();
  await teacher
    .getByRole("heading", {
      name: "Teacher created class " + runId,
      exact: true,
    })
    .waitFor();
  const classroom = (await state(teacherContext)).classes[0];
  const authCookie = (await teacherContext.cookies()).find(
    (cookie) => cookie.name === "lp",
  );
  assert.ok(authCookie?.httpOnly);
  assert.equal(authCookie.sameSite, "Strict");
  if (!local) assert.equal(authCookie.secure, true);
  // The quadratic adaptive builder is an explicit legacy test path.
  await teacher.goto(base + "/?view=assignments");
  await teacher.getByLabel("Upload lesson PDF").setInputFiles({
    name: "lesson.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync("tests/fixtures/lesson.pdf"),
  });
  await teacher
    .getByRole("button", { name: "Approve material and objectives" })
    .click();
  await teacher
    .getByText("Material objective and concepts approved.", { exact: true })
    .waitFor();
  await teacher.getByLabel("Class", { exact: true }).selectOption(classroom.id);
  await teacher.getByLabel("Assignment title").fill(assessmentName);
  await teacher
    .getByLabel("Question set", { exact: true })
    .selectOption("custom");
  await teacher
    .getByLabel("Initial factorization: first constant", { exact: true })
    .fill("-9");
  await teacher
    .getByLabel("Initial factorization: second constant", { exact: true })
    .fill("2");
  await teacher
    .getByLabel("Initial equation: first constant", { exact: true })
    .fill("8");
  await teacher
    .getByLabel("Initial equation: second constant", { exact: true })
    .fill("3");
  await teacher
    .getByLabel("Expansion reassessment: first constant", { exact: true })
    .fill("-10");
  await teacher
    .getByRole("button", { name: "Preview questions for approval" })
    .click();
  await teacher
    .getByText(
      "Questions generated and checked. Review the complete set before publishing.",
      { exact: true },
    )
    .waitFor();
  await teacher
    .getByRole("checkbox", { name: "I reviewed the objectives" })
    .check();
  await teacher
    .getByRole("checkbox", {
      name: "This assessment contains only synthetic validation learners",
    })
    .check();
  await teacher
    .getByRole("button", { name: "Publish assessment", exact: true })
    .click();
  await teacher
    .getByText(
      "Assessment published. Students can join your class and open it from My Learning.",
      { exact: true },
    )
    .waitFor();
  const published = (await state(teacherContext)).sessions.find(
    (s) => s.name === assessmentName,
  );
  const selected = (await state(teacherContext, published.id)).selected;
  const bank = selected.questions;
  assert.equal(selected.synthetic, 1);
  assert.equal(bank.find((q) => q.id === "ds").answer, "(x-9)(x+2)");
  const assignmentRecord = (
    await request(teacherContext, "pilot-state", { sessionId: published.id })
  ).evidence.assignment;
  assert.ok(assignmentRecord.material_id);
  console.log(
    "PASS hosted teacher registration, PDF approval, authoring and publishing",
  );
  for (let i = 0; i < 2; i++) {
    const context = await newContext({
      viewport: { width: 1100, height: 850 },
    });
    contexts.push(context);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const alias =
      "CLASSROOM_" + (i === 0 ? "A" : "B") + "_" + runId.toUpperCase();
    await page.goto(base + "/?view=join&class=" + classroom.join_code);
    await page.getByLabel("Learning name").fill(alias);
    await page.getByLabel("Private password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Join class", exact: true }).click();
    await page
      .getByRole("button", { name: new RegExp(assessmentName) })
      .click();
    assert.equal(
      await page.getByRole("button", { name: "Return to teacher" }).count(),
      0,
    );
    await page
      .getByRole("heading", { name: bank[0].prompt, exact: true })
      .waitFor();
    const initial = await state(context);
    assert.equal(initial.pilot.sessionId, published.id);
    assert.equal(initial.pilot.current.answer, undefined);
    // Ordinary students cannot preview answer keys or read the teacher workspace.
    assert.equal(
      (
        await context.request.post(base + "/api/action", {
          data: {
            action: "pilot-assessment-preview",
            itemConfig: { variant: "core" },
          },
        })
      ).status(),
      401,
    );
    const touched = [];
    let hint = false,
      revision = false;
    for (let step = 0; step < 16; step++) {
      const current = (await state(context)).pilot;
      if (!current.current) break;
      const q = bank.find((q) => q.id === current.current.id);
      touched.push(q.id);
      await page
        .getByRole("heading", { name: q.prompt, exact: true })
        .waitFor();
      if (q.phase === "practice" && !hint) {
        await page.getByRole("button", { name: "Show next hint" }).click();
        await page.getByText("Hint 1:", { exact: false }).waitFor();
        hint = true;
      }
      let answer = q.answer;
      if (i === 0 && ["ds", "ps1"].includes(q.id))
        answer = q.answer.replace(
          /([+-])(\d+)/g,
          (_, sign, n) => (sign === "+" ? "-" : "+") + n,
        );
      if (i === 1 && ["dz", "pz1"].includes(q.id)) answer = q.patternAnswer;
      const input = page.getByLabel("Your answer", { exact: false }).first();
      if (q.options) await input.selectOption(answer);
      else await input.fill(answer);
      await page
        .getByLabel("How confident are you before feedback? (0–100%)")
        .fill(q.phase === "diagnostic" ? "85" : "70");
      await page
        .getByLabel("Explain your thinking (optional)")
        .fill(
          i === 0
            ? "I checked factor signs."
            : "I considered which factor becomes zero.",
        );
      const saved = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/action") &&
          r.request().postDataJSON().action === "pilot-answer",
      );
      await page.getByRole("button", { name: "Check my answer" }).click();
      assert.equal((await saved).status(), 200);
      await page.getByText(q.explanation, { exact: true }).first().waitFor();
      if (!revision) {
        await page
          .getByLabel("Try a revised answer (assisted practice)")
          .first()
          .fill(q.answer);
        await page
          .getByRole("button", { name: "Save revision" })
          .first()
          .click();
        await page.getByText("Revision:", { exact: false }).first().waitFor();
        await page
          .getByLabel("What did you realize after checking your answer?")
          .first()
          .fill("I should verify the rule with the original equation.");
        await page
          .getByRole("button", { name: "Save reflection" })
          .first()
          .click();
        await page
          .getByText(
            "Reflection: I should verify the rule with the original equation.",
            { exact: true },
          )
          .waitFor();
        revision = true;
        await page.reload();
      }
    }
    const completed = (await state(context)).pilot;
    assert.equal(completed.decision.kind, "complete");
    assert.ok(hint && revision);
    assert.equal(completed.attempts.length, 11);
    assert.equal(completed.attempts.filter((a) => a.hintCount > 0).length, 1);
    assert.deepEqual(
      touched.filter((id) => bank.find((q) => q.id === id).phase === "mastery"),
      i === 0 ? ["ms1", "ms2"] : ["mz1", "mz2"],
    );
    const axe = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      axe.violations
        .filter((v) => ["critical", "serious"].includes(v.impact))
        .map((v) => v.id),
      [],
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: out + "learner-" + i + ".png" });
    answers.push({
      alias,
      runId: completed.runId,
      attempts: completed.attempts.length,
      questions: touched,
    });
    console.log(
      "PASS learner",
      i + 1,
      "completed",
      completed.attempts.length,
      "stored responses",
    );
    await context.close();
  }
  // Authenticate anew, using the same student login and the published assessment.
  const returning = await newContext();
  contexts.push(returning);
  const page = await returning.newPage();
  await page.goto(base + "/?view=join&class=" + classroom.join_code);
  await page.getByLabel("Learning name").fill(answers[0].alias);
  await page.getByLabel("Private password", { exact: true }).fill(password);
  await page
    .getByRole("checkbox", { name: "Join for the first time" })
    .uncheck();
  await page
    .getByRole("button", { name: "Return to class", exact: true })
    .click();
  await page.getByRole("button", { name: new RegExp(assessmentName) }).click();
  await page
    .getByRole("heading", { name: "Progress review", exact: true })
    .waitFor();
  assert.equal((await state(returning)).pilot.attempts.length, 11);
  await teacher
    .getByRole("button", { name: "Learning Evidence", exact: true })
    .click();
  await teacher
    .getByRole("button", { name: new RegExp(assessmentName) })
    .click();
  await teacher.locator(".pilot-learner").first().waitFor();
  assert.equal(await teacher.getByText("75%", { exact: true }).count(), 2);
  const evidence = (
    await request(teacherContext, "pilot-state", { sessionId: published.id })
  ).evidence;
  const learners = answers.map((a) =>
    evidence.learners.find((l) => l.code === a.alias),
  );
  assert.deepEqual(
    learners.map((l) => l.diagnosticScore),
    [75, 75],
  );
  assert.equal(learners[0].decision.hypotheses[0].status, "supported");
  assert.equal(learners[1].decision.hypotheses[1].status, "supported");
  assert.notEqual(learners[0].decision.reason, learners[1].decision.reason);
  assert.deepEqual(
    learners.map(
      (l) =>
        l.decisionHistory.find(
          (d) =>
            d.item_id &&
            bank.find((q) => q.id === d.item_id).phase === "practice",
        ).item_id,
    ),
    ["is1", "iz1"],
  );
  for (const card of await teacher.locator(".pilot-learner").all()) {
    await card
      .locator("summary")
      .filter({ hasText: "Answer → evidence" })
      .click();
    await card.getByText("reflection · ds", { exact: true }).waitFor();
    assert.ok((await card.innerText()).includes("I should verify the rule"));
  }
  await teacher.screenshot({
    path: out + "teacher-evidence.png",
    fullPage: true,
  });
  const teacherAxe = await new AxeBuilder({ page: teacher }).analyze();
  assert.deepEqual(
    teacherAxe.violations
      .filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => v.id),
    [],
  );
  await teacher
    .getByRole("button", { name: "Pilot / Demo", exact: true })
    .click();
  await teacher
    .getByLabel("Cohort name")
    .fill("Synthetic validation cohort " + runId);
  await teacher
    .getByRole("checkbox", { name: "Synthetic validation cohort", exact: true })
    .check();
  await teacher
    .getByRole("button", { name: "Create evaluation cohort" })
    .click();
  await teacher
    .getByLabel("Independent outcome CSV")
    .fill(
      "participant_id,condition,baseline,post,delayed,independent,source,assessment_date\nSYNTH_A,learnproof_adaptive,50,70,,true,Synthetic external scoring fixture,2026-11-05\nSYNTH_B,google_forms_teacher_feedback,50,60,,true,Synthetic external scoring fixture,2026-11-05",
    );
  await teacher
    .getByRole("button", { name: "Import independent outcomes" })
    .click();
  await teacher
    .getByText("2 external assessment records saved.", { exact: true })
    .waitFor();
  const download = teacher.waitForEvent("download");
  await teacher
    .getByRole("button", { name: "Export evaluation CSV", exact: true })
    .click();
  await (await download).saveAs(out + "excluded-synthetic.csv");
  assert.ok(
    !readFileSync(out + "excluded-synthetic.csv", "utf8").includes("SYNTH_A"),
  );
  await teacher
    .getByRole("checkbox", {
      name: "Explicitly include SYNTHETIC demo data in this export",
    })
    .check();
  const includedDownload = teacher.waitForEvent("download");
  await teacher
    .getByRole("button", { name: "Export evaluation CSV", exact: true })
    .click();
  await (await includedDownload).saveAs(out + "included-synthetic.csv");
  assert.ok(
    readFileSync(out + "included-synthetic.csv", "utf8").includes("SYNTH_A"),
  );
  const responseExport = await request(
    teacherContext,
    "pilot-evidence-export",
    { sessionId: published.id, includeSynthetic: true },
  );
  assert.ok(responseExport.csv.includes("confidence_before_feedback"));
  writeFileSync(out + "response-evidence.csv", responseExport.csv);
  const classSize = Number(process.env.TEST_CLASS_SIZE ?? 2);
  assert.ok(Number.isInteger(classSize) && classSize >= 2 && classSize <= 30);
  for (let offset = 2; offset < classSize; offset += 4) {
    await Promise.all(
      Array.from(
        { length: Math.min(4, classSize - offset) },
        async (_, index) => {
          const enrolled = await newContext();
          await request(enrolled, "join-class", {
            code: classroom.join_code,
            alias: "SIZE_" + runId + "_" + (offset + index),
            password: crypto.randomUUID(),
            newMember: true,
          });
          await request(enrolled, "open-check", { sessionId: published.id });
          const saved = await state(enrolled);
          assert.equal(saved.pilot.current.id, "ds");
          assert.equal(saved.pilot.attempts.length, 0);
          await enrolled.close();
        },
      ),
    );
  }
  const classEvidence = (
    await request(teacherContext, "pilot-state", { sessionId: published.id })
  ).evidence;
  assert.equal(classEvidence.learners.length, classSize);
  assert.equal(
    classEvidence.learners.filter((l) => l.diagnosticScore === null).length,
    classSize - 2,
  );
  console.log(
    "PASS teacher dashboard with",
    classSize,
    "normally enrolled learners",
  );
  const otherTeacher = await newContext();
  await request(otherTeacher, "register", {
    username: "classroom-isolation-" + runId + "@example.test",
    password: crypto.randomUUID(),
    role: "teacher",
  });
  for (const data of [
    { action: "pilot-state", sessionId: published.id },
    {
      action: "pilot-evidence-export",
      sessionId: published.id,
      includeSynthetic: true,
    },
    {
      action: "pilot-material-download",
      materialId: assignmentRecord.material_id,
    },
  ])
    assert.equal(
      (
        await otherTeacher.request.post(base + "/api/action", { data })
      ).status(),
      403,
    );
  await otherTeacher.close();
  assert.deepEqual(errors, []);
  writeFileSync(
    out + "result.json",
    JSON.stringify(
      {
        passed: true,
        base,
        assessmentId: published.id,
        classSize,
        ordinaryTeacher: true,
        ordinaryEnrollment: true,
        sameAssessment: true,
        initialScores: [75, 75],
        distinctProbes: ["ps1", "pz1"],
        distinctPractice: ["is1", "iz1"],
        mastery: answers.map((a) =>
          a.questions.filter(
            (id) => bank.find((q) => q.id === id).phase === "mastery",
          ),
        ),
        persistentRelogin: true,
        accessControls: {
          anonymousExportDenied: true,
          crossOriginDenied: true,
          secureCookies: !local,
          crossTeacherDenied: true,
        },
        synthetic: true,
        consoleErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS ordinary teacher authoring/PDF/publishing, two enrolled students, equal scores/different evidence/practice/mastery, persistence/relogin, dashboard and exports",
  );
} catch (e) {
  await teacher.screenshot({ path: out + "failure.png" });
  writeFileSync(out + "failure.txt", await teacher.locator("body").innerText());
  console.error("Browser errors:", errors);
  throw e;
} finally {
  await browser.close();
}
