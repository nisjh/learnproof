import assert from "node:assert/strict";
import {build} from "esbuild";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const { chromium } = await import(
  process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? "playwright"
);
const { default: AxeBuilder } = await import(
  process.env.LEARNPROOF_AXE_MODULE ?? "@axe-core/playwright"
);
const base = process.env.TEST_URL ?? "http://127.0.0.1:5173";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base))
  throw Error("Local synthetic QA only");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  page = await context.newPage(),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// Optional browser storage may be disabled; the full demo must still work.
await context.addInitScript(() => {
  Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Storage unavailable"); } });
});
const out = "outputs/pilot/";
mkdirSync(out, { recursive: true });
await build({entryPoints:['lib/pilot/curriculum.ts'],outfile:out+'curriculum.mjs',bundle:true,format:'esm'});
const call = async (action, fields = {}) => {
  const r = await context.request.post(base + "/api/action", {
    data: { action, ...fields },
  });
  const b = await r.json();
  assert.ok(r.ok(), JSON.stringify(b));
  return b;
};
try {
  await page.goto(base + "/?view=demo");
  await page.getByRole("button", { name: "Open a synthetic demo", exact: true }).click();
  await page
    .getByRole("heading", { name: "Create a factoring assignment" })
    .waitFor();
  await page
    .getByLabel("Upload lesson PDF")
    .setInputFiles({
      name: "factoring-lesson.pdf",
      mimeType: "application/pdf",
      buffer: readFileSync("tests/fixtures/lesson.pdf"),
    });
  await page
    .getByRole("button", { name: "Approve material and objectives" })
    .waitFor();
  await page
    .getByLabel("Lesson objectives (editable)")
    .fill(
      "Factor monic quadratics, solve using zero product and verify roots.",
    );
  await page
    .getByRole("button", { name: "Approve material and objectives" })
    .click();
  await page
    .getByText("Material objective and concepts approved.", { exact: true })
    .waitFor();
  await page.getByLabel("Class", { exact: true }).selectOption({ index: 1 });
  await page
    .getByLabel("Assignment title")
    .fill("Synthetic pilot browser comparison");
  await page.getByRole("button",{name:"Preview questions for approval"}).click();
  await page.getByText("Questions generated and checked. Review the complete set before publishing.",{exact:true}).waitFor();
  await page
    .getByRole("checkbox", { name: "I reviewed the objectives" })
    .check();
  await page.getByRole("button", { name: "Publish assessment" }).click();
  await page
    .getByRole("button", { name: "Create two synthetic learner traces" })
    .click();
  await page
    .getByText("Two synthetic learners completed the same engine", {
      exact: false,
    })
    .waitFor();
  // Completion notice precedes the asynchronous evidence refresh.
  await page.getByText("75%", { exact: true }).nth(1).waitFor();
  assert.equal(await page.getByText("75%", { exact: true }).count(), 2);
  const cards = page.locator(".pilot-learner");
  assert.equal(await cards.count(), 2);
  const state = await (await context.request.get(base + "/api/state")).json();
  const session = state.sessions.find(
    (s) => s.name === "Synthetic pilot browser comparison",
  );
  const evidence = (await call("pilot-state", { sessionId: session.id }))
    .evidence;
  assert.equal(
    evidence.learners.every((l) => l.decision.kind === "complete"),
    true,
  );
  for (let i = 0; i < 2; i++) {
    await cards
      .nth(i)
      .getByRole("button", { name: /Open as/ })
      .click();
    await page
      .getByRole("heading", { name: "My progress", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Return to teacher" }).click();
    await page
      .getByRole("button", { name: "Learning Evidence", exact: true })
      .click();
    await page
      .getByRole("button", { name: /Synthetic pilot browser comparison/ })
      .click();
    await page.locator(".pilot-learner").first().waitFor();
  }
  const learner = page.locator(".pilot-learner").first();
  await learner
    .locator("summary")
    .filter({ hasText: "Factor signs ·" })
    .click();
  await learner
    .getByLabel("Review Factor signs", { exact: true })
    .selectOption("reject");
  await learner
    .getByLabel("Observed reason for review")
    .first()
    .fill("Teacher walkthrough: interpretation needs discussion.");
  await learner
    .getByRole("button", { name: "Save teacher review" })
    .first()
    .click();
  await page
    .getByText("Teacher review saved in the audit history.", { exact: true })
    .waitFor();
  await page.screenshot({ path: out + "teacher-evidence.png", fullPage: true });
  const axe = await new AxeBuilder({ page }).analyze();
  writeFileSync(out + "axe.json", JSON.stringify(axe.violations, null, 2));
  assert.deepEqual(
    axe.violations
      .filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => v.id),
    [],
  );
  await page.getByRole("button", { name: "Pilot / Demo", exact: true }).click();
  await page.getByLabel("Cohort name").fill("Synthetic browser comparison");
  await page.getByRole("button", { name: "Create evaluation cohort" }).click();
  await page
    .getByLabel("Independent outcome CSV")
    .fill(
      "participant_id,condition,baseline,post,delayed,independent,source,assessment_date\nQA01,google_forms_teacher_feedback,40,60,,true,External teacher form,2026-11-05",
    );
  await page
    .getByRole("button", { name: "Import independent outcomes" })
    .click();
  await page
    .getByText("1 external assessment records saved.", { exact: true })
    .waitFor();
  const dl = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export evaluation CSV", exact: true })
    .click();
  await (await dl).saveAs(out + "synthetic-excluded.csv");
  await page
    .getByText("Synthetic rows excluded; this export contains headers only.", {
      exact: true,
    })
    .waitFor();
  // Reuse one isolated demo participant for an actual question-by-question browser journey.
  const l = evidence.learners[0];
  await call("pilot-delete-run", { runId: l.id, confirm: "DELETE" });
  await call("demo-student", { participantId: l.participant_id });
  await page.goto(base + "/?view=student");
  const m = await (await context.request.get(base + "/api/state")).json();
  assert.ok(m.pilot.current);
  assert.equal(m.pilot.current.answer, undefined);
  const curriculum = (await import("../outputs/pilot/curriculum.mjs")).items;
  let hints = false,
    revised = false;
  for (let step = 0; step < 16; step++) {
    const s = (await (await context.request.get(base + "/api/state")).json())
      .pilot;
    if (!s.current) break;
    const item = curriculum.find((q) => q.id === s.current.id);
    if (item.phase === "practice" && !hints) {
      await page.getByRole("button", { name: "Show next hint" }).click();
      await page.getByText("Hint 1:", { exact: false }).waitFor();
      hints = true;
    }
    const input = page.getByLabel("Your answer", { exact: false }).first();
    if (item.options) await input.selectOption(item.answer);
    else
      await input.fill(
        item.id === "ds"
          ? "(x+4)(x-3)"
          : item.id === "ps1"
            ? "(x+5)(x-3)"
            : item.answer,
      );
    await page
      .getByLabel("How confident are you before feedback? (0–100%)")
      .fill("80");
    await page
      .getByLabel("Explain your thinking (optional)")
      .fill("I checked the factors and roots.");
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/action") &&
        r.request().postDataJSON().action === "pilot-answer",
    );
    await page.getByRole("button", { name: "Check my answer" }).click();
    assert.equal((await response).status(), 200);
    await page.waitForFunction(async (old) => {
      const s = await (await fetch("/api/state")).json();
      return s.pilot.decisionId !== old;
    }, s.decisionId);
    await page.getByText(item.explanation, { exact: true }).first().waitFor();
    if (!revised) {
      await page
        .getByLabel("Try a revised answer (assisted practice)")
        .first()
        .fill(item.answer);
      await page.getByRole("button", { name: "Save revision" }).first().click();
      await page.getByText("Revision:", { exact: false }).first().waitFor();
      await page
        .getByLabel("What did you realize after checking your answer?")
        .first()
        .fill("The middle coefficient has to match.");
      await page
        .getByRole("button", { name: "Save reflection" })
        .first()
        .click();
      await page
        .getByText("Reflection: The middle coefficient has to match.", {
          exact: true,
        })
        .waitFor();
      revised = true;
    }
  }
  const done = (await (await context.request.get(base + "/api/state")).json())
    .pilot;
  assert.equal(done.decision.kind, "complete");
  assert.ok(hints && revised);
  assert.equal(done.attempts.filter((a) => a.hintCount > 0).length, 1);
  await page.screenshot({ path: out + "student-complete.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: out + "student-mobile.png", fullPage: true });
  assert.deepEqual(errors, []);
  writeFileSync(
    out + "browser-result.json",
    JSON.stringify(
      {
        passed: true,
        initialScores: evidence.learners.map((l) => l.diagnosticScore),
        studentAttempts: done.attempts.length,
        hints,
        revised,
        seriousAxeViolations: 0,
        consoleErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS complete pilot browser workflow, PDF, comparison, both students, override, export, hints, revisions, reflections, reassessment, mobile and axe",
  );
} catch (e) {
  await page.screenshot({ path: out + "failure.png", fullPage: true });
  writeFileSync(out + "failure.txt", await page.locator("body").innerText());
  throw e;
} finally {
  await browser.close();
}
